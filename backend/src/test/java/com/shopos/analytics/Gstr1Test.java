package com.shopos.analytics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shopos.common.security.JwtService;
import com.shopos.common.util.CsvWriter;
import com.shopos.support.IntegrationTest;
import com.shopos.support.TestFixtures;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

class Gstr1Test extends IntegrationTest {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    @Autowired
    MockMvc mvc;
    @Autowired
    ObjectMapper mapper;
    @Autowired
    TestFixtures fixtures;
    @Autowired
    JwtService jwt;
    @Autowired
    Clock clock;

    @Test
    void csvWriterFormatsBomCrlfQuotingAndFormulaEscaping() {
        byte[] bytes = CsvWriter.write(
                List.of("Text", "Formula", "Comma,Quote", "NegativeAmount"),
                List.of(List.of("plain", "=1+1", "a, \"b\"", new BigDecimal("-50.00"))));

        assertThat(bytes[0]).isEqualTo((byte) 0xEF);
        assertThat(bytes[1]).isEqualTo((byte) 0xBB);
        assertThat(bytes[2]).isEqualTo((byte) 0xBF);

        String csv = new String(bytes, StandardCharsets.UTF_8);
        assertThat(csv).startsWith("\uFEFF");
        assertThat(csv).isEqualTo(
                "\uFEFFText,Formula,\"Comma,Quote\",NegativeAmount\r\n"
                        + "plain,'=1+1,\"a, \"\"b\"\"\",-50.00\r\n");
    }

    @Test
    void unregisteredShopGetsGstNotRegisteredOnGstr1() throws Exception {
        var unreg = fixtures.tenant("9800000001");
        String ownerBearer = "Bearer " + jwt.issue(
                unreg.owner().userId(), unreg.owner().shopId(), unreg.owner().role(), 0, false).token();
        String month = YearMonth.from(clock.instant().atZone(IST)).toString();

        mvc.perform(get("/api/v1/analytics/gstr1")
                        .param("month", month)
                        .param("section", "B2B")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("GST_NOT_REGISTERED"));

        mvc.perform(get("/api/v1/analytics/gstr1/warnings")
                        .param("month", month)
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("GST_NOT_REGISTERED"));
    }

    @Test
    void exportsAllSectionsWithNettedReturnsFormulaEscapingAndEmptyHeaders() throws Exception {
        var tenant = fixtures.tenant("9800000002");
        String ownerBearer = "Bearer " + jwt.issue(
                tenant.owner().userId(), tenant.owner().shopId(), tenant.owner().role(), 0, false).token();
        String month = YearMonth.from(clock.instant().atZone(IST)).toString();

        mvc.perform(put("/api/v1/shop")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"GST Shop","phone":"9800000002","addressLine":null,"city":"Pune",
                                 "stateCode":"27","pincode":"411001","gstRegistrationType":"REGULAR",
                                 "gstin":"27ABCDE1234F1Z5","upiId":null,"upiPayeeName":null,"invoicePrefix":"GST"}
                                """))
                .andExpect(status().isOk());

        // Empty B2B section -> BOM + header row only
        String emptyB2b = mvc.perform(get("/api/v1/analytics/gstr1")
                        .param("month", month)
                        .param("section", "B2B")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"GSTR1_27ABCDE1234F1Z5_" + month + "_B2B.csv\""))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(emptyB2b).isEqualTo(
                "\uFEFFGSTIN/UIN of Recipient,Receiver Name,Invoice Number,Invoice Date,Invoice Value,"
                        + "Place Of Supply,Reverse Charge,Invoice Type,Rate,Taxable Value,CGST Amount,"
                        + "SGST Amount,Cess Amount\r\n");

        // B2C product without HSN, 5% tax inclusive = 105.00
        String b2cProd = mvc.perform(post("/api/v1/products")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Loose Snacks","sku":null,"barcode":null,"category":"General",
                                 "unit":"PAC","hsnCode":null,"sellingPrice":105.00,"mrp":null,
                                 "costPrice":80.00,"taxRate":5.00,"taxInclusive":true,
                                 "stockQty":10,"lowStockThreshold":2,"attributesJson":{}}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID b2cProdId = UUID.fromString(mapper.readTree(b2cProd).get("id").asText());

        // B2B product with HSN 0713, 18% tax inclusive = 118.00
        String b2bProd = mvc.perform(post("/api/v1/products")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Toor Dal","sku":null,"barcode":null,"category":"General",
                                 "unit":"PAC","hsnCode":"0713","sellingPrice":118.00,"mrp":null,
                                 "costPrice":90.00,"taxRate":18.00,"taxInclusive":true,
                                 "stockQty":10,"lowStockThreshold":2,"attributesJson":{}}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID b2bProdId = UUID.fromString(mapper.readTree(b2bProd).get("id").asText());

        // Customer with formula-prefixed name and GSTIN
        String custJson = mvc.perform(post("/api/v1/customers")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"=Malicious, Co","phone":"9800000011",
                                 "gstin":"27AAAAA0000A1Z5","addressLine":null,"creditLimit":null}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID custId = UUID.fromString(mapper.readTree(custJson).get("id").asText());

        // B2C sale (2 units = 210.00) + return (1 unit = 105.00)
        String b2cInv = mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":210.00,"customerId":null,
                                 "items":[{"productId":"%s","quantity":2,"lineDiscountAmount":0,"serialNumbers":[]}],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[{"mode":"CASH","amount":210.00,"reference":null}],
                                                   "cashTendered":null,"changeReturned":null}}
                                """.formatted(UUID.randomUUID(), b2cProdId)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode b2cInvNode = mapper.readTree(b2cInv);
        mvc.perform(post("/api/v1/invoices/{id}/returns", b2cInvNode.get("id").asText())
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","refundMode":"CASH","reason":"Return 1",
                                 "items":[{"invoiceItemId":"%s","quantity":1,"restocked":true,"serialNumbers":[]}]}
                                """.formatted(UUID.randomUUID(), b2cInvNode.get("items").get(0).get("id").asText())))
                .andExpect(status().isCreated());

        // B2B sale (2 units = 236.00) + return (1 unit = 118.00)
        String b2bInv = mvc.perform(post("/api/v1/invoices")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","expectedGrandTotal":236.00,"customerId":"%s",
                                 "items":[{"productId":"%s","quantity":2,"lineDiscountAmount":0,"serialNumbers":[]}],
                                 "billDiscount":null,
                                 "paymentDetails":{"splits":[{"mode":"CASH","amount":236.00,"reference":null}],
                                                   "cashTendered":null,"changeReturned":null}}
                                """.formatted(UUID.randomUUID(), custId, b2bProdId)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode b2bInvNode = mapper.readTree(b2bInv);
        mvc.perform(post("/api/v1/invoices/{id}/returns", b2bInvNode.get("id").asText())
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"idempotencyKey":"%s","refundMode":"CASH","reason":"Return 1",
                                 "items":[{"invoiceItemId":"%s","quantity":1,"restocked":true,"serialNumbers":[]}]}
                                """.formatted(UUID.randomUUID(), b2bInvNode.get("items").get(0).get("id").asText())))
                .andExpect(status().isCreated());

        // Warnings list includes Loose Snacks (missing HSN)
        mvc.perform(get("/api/v1/analytics/gstr1/warnings")
                        .param("month", month)
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.missingHsn.length()").value(1))
                .andExpect(jsonPath("$.missingHsn[0].productId").value(b2cProdId.toString()));

        // B2B has formula-escaped & quoted receiver name
        String b2bCsv = mvc.perform(get("/api/v1/analytics/gstr1")
                        .param("month", month).param("section", "B2B")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(b2bCsv).contains("27AAAAA0000A1Z5,\"'=Malicious, Co\",GST/");

        // B2CS nets return (200 - 100 = 100.00 taxable)
        String b2csCsv = mvc.perform(get("/api/v1/analytics/gstr1")
                        .param("month", month).param("section", "B2CS")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(b2csCsv).contains("OE,27,5.00,100.00,2.50,2.50,0.00\r\n");

        // CDNR includes B2B credit note
        String cdnrCsv = mvc.perform(get("/api/v1/analytics/gstr1")
                        .param("month", month).param("section", "CDNR")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(cdnrCsv).contains("27AAAAA0000A1Z5,\"'=Malicious, Co\",CN/");

        // HSN nets both B2B and B2C quantities to 1.000
        String hsnCsv = mvc.perform(get("/api/v1/analytics/gstr1")
                        .param("month", month).param("section", "HSN")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(hsnCsv).contains("B2B,0713,PAC,18.00,1.000,118.00,100.00,0.00,9.00,9.00,0.00\r\n");
        assertThat(hsnCsv).contains("B2C,,PAC,5.00,1.000,105.00,100.00,0.00,2.50,2.50,0.00\r\n");

        // DOCS lists 2 invoices and 2 credit notes
        String docsCsv = mvc.perform(get("/api/v1/analytics/gstr1")
                        .param("month", month).param("section", "DOCS")
                        .header(HttpHeaders.AUTHORIZATION, ownerBearer))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(docsCsv).contains("Invoices for outward supply,");
        assertThat(docsCsv).contains(",2,0\r\n");
        assertThat(docsCsv).contains("Credit Note,");
    }
}
