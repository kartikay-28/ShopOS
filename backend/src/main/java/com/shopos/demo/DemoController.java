package com.shopos.demo;

import com.shopos.auth.dto.AuthResponse;
import com.shopos.demo.dto.DemoLoginRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class DemoController {
    private final DemoSeederService demo;

    public DemoController(DemoSeederService demo) {
        this.demo = demo;
    }

    @PostMapping("/demo-login")
    public AuthResponse demoLogin(@Valid @RequestBody DemoLoginRequest request) {
        return demo.demoLogin(request.shopType());
    }
}
