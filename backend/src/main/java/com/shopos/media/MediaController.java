package com.shopos.media;

import com.shopos.media.dto.MediaSignatureResponse;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/media")
public class MediaController {
    private final MediaService mediaService;

    public MediaController(MediaService mediaService) {
        this.mediaService = mediaService;
    }

    @PostMapping("/signature")
    @PreAuthorize("hasAnyRole('OWNER','MANAGER')")
    public MediaSignatureResponse signature() {
        return mediaService.generateCloudinarySignature();
    }
}
