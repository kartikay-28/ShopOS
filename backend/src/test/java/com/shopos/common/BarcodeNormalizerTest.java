package com.shopos.common;

import static org.assertj.core.api.Assertions.assertThat;

import com.shopos.common.util.BarcodeNormalizer;
import org.junit.jupiter.api.Test;

class BarcodeNormalizerTest {
    @Test
    void handlesNullBlankAndControlCharacters() {
        assertThat(BarcodeNormalizer.normalize(null)).isEmpty();
        assertThat(BarcodeNormalizer.normalize("")).isEmpty();
        assertThat(BarcodeNormalizer.normalize("   \t\r\n  ")).isEmpty();
        assertThat(BarcodeNormalizer.normalize("  \u00008901234567890\r\n "))
                .contains("8901234567890");
    }

    @Test
    void stripsLeadingZeroOnlyOnThirteenDigitUpcEan13() {
        assertThat(BarcodeNormalizer.normalize("0012345678905")).contains("012345678905");
        assertThat(BarcodeNormalizer.normalize("0890123456789")).contains("890123456789");
        assertThat(BarcodeNormalizer.normalize("2001000000012")).contains("2001000000012");
        assertThat(BarcodeNormalizer.normalize("012345678901")).contains("012345678901");
    }

    @Test
    void upperCasesInternalShpPrefixCaseInsensitively() {
        assertThat(BarcodeNormalizer.normalize("shp-000001")).contains("SHP-000001");
        assertThat(BarcodeNormalizer.normalize("Shp-000042")).contains("SHP-000042");
        assertThat(BarcodeNormalizer.normalize("SHP-12ab._")).contains("SHP-12AB._");
    }

    @Test
    void validatesLengthAndAllowedCharacters() {
        assertThat(BarcodeNormalizer.normalize("123")).isEmpty();
        assertThat(BarcodeNormalizer.normalize("1234")).contains("1234");
        assertThat(BarcodeNormalizer.normalize("A".repeat(48))).contains("A".repeat(48));
        assertThat(BarcodeNormalizer.normalize("A".repeat(49))).isEmpty();
        assertThat(BarcodeNormalizer.normalize("AB_12.cd-34")).contains("AB_12.cd-34");
        assertThat(BarcodeNormalizer.normalize("ABC/123")).isEmpty();
        assertThat(BarcodeNormalizer.normalize("ABC 123")).isEmpty();
        assertThat(BarcodeNormalizer.normalize("ABC@123")).isEmpty();
    }
}
