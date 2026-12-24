package com.shopos.auth;

import com.shopos.auth.dto.PinUpdateRequest;
import com.shopos.auth.dto.StaffCreateRequest;
import com.shopos.auth.dto.StaffUpdateRequest;
import com.shopos.auth.dto.SwitchableUserResponse;
import com.shopos.auth.dto.UserResponse;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/staff")
public class StaffController {
    private final StaffService staffService;

    public StaffController(StaffService staffService) {
        this.staffService = staffService;
    }

    @GetMapping
    @PreAuthorize("hasRole('OWNER')")
    public List<UserResponse> list() {
        return staffService.list();
    }

    @GetMapping("/switchable")
    public List<SwitchableUserResponse> switchable() {
        return staffService.switchable();
    }

    @PostMapping
    @PreAuthorize("hasRole('OWNER')")
    @ResponseStatus(HttpStatus.CREATED)
    public UserResponse create(@Valid @RequestBody StaffCreateRequest request) {
        return staffService.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('OWNER')")
    public UserResponse update(@PathVariable UUID id, @Valid @RequestBody StaffUpdateRequest request) {
        return staffService.update(id, request);
    }

    @PutMapping("/{id}/pin")
    @PreAuthorize("hasRole('OWNER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void setPin(@PathVariable UUID id, @Valid @RequestBody PinUpdateRequest request) {
        staffService.setPin(id, request);
    }
}
