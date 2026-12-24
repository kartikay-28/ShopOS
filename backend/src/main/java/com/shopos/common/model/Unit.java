package com.shopos.common.model;

public enum Unit {
    NOS, KGS, GMS, LTR, MLT, MTR, PAC, BOX, DOZ, PRS;

    public boolean fractional() {
        return this == KGS || this == GMS || this == LTR || this == MLT || this == MTR;
    }
}
