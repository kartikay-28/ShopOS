package com.shopos.support;

import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.containers.PostgreSQLContainer;

@SpringBootTest(properties = {
        "JWT_SECRET=dGVzdC1vbmx5LXNlY3JldC10ZXN0LW9ubHktc2VjcmV0LTAx",
        "CLOUDINARY_CLOUD_NAME=test", "CLOUDINARY_API_KEY=test", "CLOUDINARY_API_SECRET=test",
        "CORS_ALLOWED_ORIGINS=http://localhost:5173", "PUBLIC_APP_URL=http://localhost:5173",
        "DEMO_ENABLED=false",
        "DATABASE_URL=unused", "DATABASE_USERNAME=unused", "DATABASE_PASSWORD=unused"})
@AutoConfigureMockMvc
public abstract class IntegrationTest {
    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    static { POSTGRES.start(); }   // one container for the whole test run
}
