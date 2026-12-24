package com.shopos.auth.dto;

import com.shopos.common.model.Role;
import java.util.UUID;

public record SwitchableUserResponse(UUID id, String fullName, Role role) {}
