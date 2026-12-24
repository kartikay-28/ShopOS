package com.shopos.common.security;

import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/** Not a @Component: SecurityConfig instantiates it, so it is registered only once. */
public class JwtAuthFilter extends OncePerRequestFilter {
    private final JwtService jwt;
    private final UserStatusService users;

    public JwtAuthFilter(JwtService jwt, UserStatusService users) {
        this.jwt = jwt;
        this.users = users;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return request.getRequestURI().startsWith("/api/v1/public/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        try {
            authenticate(request.getHeader(HttpHeaders.AUTHORIZATION));
            chain.doFilter(request, response);
        } finally {
            TenantContext.clear();
        }
    }

    private void authenticate(String header) {
        if (header == null || !header.startsWith("Bearer ")) {
            return;
        }
        try {
            JwtService.Claims c = jwt.parse(header.substring(7));
            var status = users.get(c.userId()).orElse(null);
            if (status == null || !status.active() || status.tokenVersion() != c.tokenVersion()
                    || !status.shopId().equals(c.shopId())) {
                return;
            }
            CurrentUser user = new CurrentUser(c.userId(), c.shopId(), c.role(), c.demo());
            TenantContext.set(user);
            SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                    user, null, List.of(new SimpleGrantedAuthority("ROLE_" + c.role().name()))));
        } catch (JwtException | IllegalArgumentException ignored) {
            // Stays anonymous. Protected routes answer 401; public routes still work.
        }
    }
}
