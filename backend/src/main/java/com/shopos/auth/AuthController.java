package com.shopos.auth;

import com.shopos.auth.dto.AuthResponse;
import com.shopos.auth.dto.LoginRequest;
import com.shopos.auth.dto.MeResponse;
import com.shopos.auth.dto.PinSwitchRequest;
import com.shopos.auth.dto.PinUpdateRequest;
import com.shopos.auth.dto.RegisterRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse register(@Valid @RequestBody RegisterRequest request) {
        return authService.register(request);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request) {
        return authService.login(request);
    }

    @PostMapping("/pin-switch")
    public AuthResponse pinSwitch(@Valid @RequestBody PinSwitchRequest request) {
        return authService.pinSwitch(request);
    }

    @GetMapping("/me")
    public MeResponse me() {
        return authService.me();
    }

    @PutMapping("/me/pin")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateOwnPin(@Valid @RequestBody PinUpdateRequest request) {
        authService.updateOwnPin(request);
    }
}
