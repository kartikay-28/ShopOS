package com.shopos.auth;

import com.shopos.auth.dto.PinUpdateRequest;
import com.shopos.auth.dto.StaffCreateRequest;
import com.shopos.auth.dto.StaffUpdateRequest;
import com.shopos.auth.dto.SwitchableUserResponse;
import com.shopos.auth.dto.UserResponse;
import com.shopos.common.error.ApiException;
import com.shopos.common.error.ErrorCode;
import com.shopos.common.model.Role;
import com.shopos.common.security.CurrentUser;
import com.shopos.common.security.TenantContext;
import com.shopos.common.security.UserStatusService;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class StaffService {
    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final UserStatusService userStatusService;
    private final Clock clock;

    public StaffService(UserRepository users, PasswordEncoder passwordEncoder,
                        UserStatusService userStatusService, Clock clock) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.userStatusService = userStatusService;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<UserResponse> list() {
        return users.findByShopIdOrderByCreatedAt(TenantContext.shopId()).stream()
                .map(AuthService::toUserResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<SwitchableUserResponse> switchable() {
        return users.findByShopIdAndIsActiveTrueOrderByFullName(TenantContext.shopId()).stream()
                .map(u -> new SwitchableUserResponse(u.getId(), u.getFullName(), u.getRole()))
                .toList();
    }

    @Transactional
    public UserResponse create(StaffCreateRequest request) {
        CurrentUser me = TenantContext.require();
        if (me.demo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "Staff cannot be modified in demo shops");
        }
        if (request.role() == Role.OWNER) {
            throw new ApiException(ErrorCode.OWNER_PROTECTED, "Cannot create an additional owner");
        }
        validateCredentialsPair(request.phone(), request.password());
        if (request.phone() != null && users.existsByPhone(request.phone())) {
            throw new ApiException(ErrorCode.DUPLICATE_PHONE, "Phone number is already registered");
        }

        Instant now = clock.instant();
        var user = new User();
        user.setShopId(me.shopId());
        user.setFullName(request.fullName().strip());
        user.setRole(request.role());
        user.setPinHash(passwordEncoder.encode(request.pin()));
        user.setPhone(request.phone());
        user.setPasswordHash(request.password() != null ? passwordEncoder.encode(request.password()) : null);
        user.setActive(true);
        user.setTokenVersion(0);
        user.setCreatedAt(now);
        user.setUpdatedAt(now);
        users.saveAndFlush(user);
        return AuthService.toUserResponse(user);
    }

    @Transactional
    public UserResponse update(UUID id, StaffUpdateRequest request) {
        CurrentUser me = TenantContext.require();
        if (me.demo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "Staff cannot be modified in demo shops");
        }

        User target = users.findByIdAndShopId(id, me.shopId())
                .orElseThrow(() -> ApiException.notFound("User"));

        if (target.getRole() == Role.OWNER) {
            if (request.role() != Role.OWNER || !Boolean.TRUE.equals(request.isActive())) {
                throw new ApiException(ErrorCode.OWNER_PROTECTED,
                        "Owner role and active status cannot be changed");
            }
        } else if (request.role() == Role.OWNER) {
            throw new ApiException(ErrorCode.OWNER_PROTECTED, "Cannot promote staff to owner");
        }

        validateCredentialsPair(request.phone(), request.password());
        boolean credentialsProvided = request.phone() != null;
        if (credentialsProvided && !request.phone().equals(target.getPhone())
                && users.existsByPhone(request.phone())) {
            throw new ApiException(ErrorCode.DUPLICATE_PHONE, "Phone number is already registered");
        }

        boolean revokeTokens = target.getRole() != request.role()
                || target.isActive() != request.isActive()
                || credentialsProvided;

        target.setFullName(request.fullName().strip());
        target.setRole(request.role());
        target.setActive(request.isActive());
        if (credentialsProvided) {
            target.setPhone(request.phone());
            target.setPasswordHash(passwordEncoder.encode(request.password()));
        }
        if (revokeTokens) {
            target.setTokenVersion(target.getTokenVersion() + 1);
            userStatusService.evictAfterCommit(target.getId());
        }
        users.flush();
        return AuthService.toUserResponse(target);
    }

    @Transactional
    public void setPin(UUID id, PinUpdateRequest request) {
        CurrentUser me = TenantContext.require();
        if (me.demo()) {
            throw new ApiException(ErrorCode.DEMO_RESTRICTED, "Staff cannot be modified in demo shops");
        }
        User target = users.findByIdAndShopId(id, me.shopId())
                .orElseThrow(() -> ApiException.notFound("User"));
        target.setPinHash(passwordEncoder.encode(request.pin()));
        target.setPinFailedAttempts((short) 0);
        target.setPinLockedUntil(null);
        target.setTokenVersion(target.getTokenVersion() + 1);
        userStatusService.evictAfterCommit(target.getId());
        users.flush();
    }

    private static void validateCredentialsPair(String phone, String password) {
        boolean hasPhone = phone != null;
        boolean hasPassword = password != null;
        if (hasPhone != hasPassword) {
            throw ApiException.invalid(hasPhone ? "password" : "phone",
                    "Phone and password must be provided together");
        }
    }
}
