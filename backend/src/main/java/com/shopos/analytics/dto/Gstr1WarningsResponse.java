package com.shopos.analytics.dto;

import java.util.List;

public record Gstr1WarningsResponse(String month, List<MissingHsn> missingHsn) {}
