import { useMutation, useQueryClient } from '@tanstack/react-query';
import { productApi, shopApi } from '@/api/endpoints';
import { refreshCatalog } from '@/features/catalog/catalog';
import type { MediaSignatureResponse, ProductResponse } from '@/types/api';
import { compressToWebp } from './compressImage';

async function uploadToCloudinary(blob: Blob, s: MediaSignatureResponse) {
  const form = new FormData();
  form.set('file', blob, 'product.webp');
  form.set('api_key', s.apiKey);
  form.set('timestamp', String(s.timestamp));
  form.set('public_id', s.publicId);
  form.set('allowed_formats', s.allowedFormats);
  form.set('signature', s.signature);
  // Plain fetch: our bearer token must never be sent to Cloudinary.
  const res = await fetch(s.uploadUrl, { method: 'POST', body: form, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error('Image upload failed. Try again.');
  return (await res.json()) as { secure_url: string; public_id: string };
}

export function useCompressedImageUpload() {
  const client = useQueryClient();
  return useMutation<ProductResponse, Error, { productId: string; file: File }>({
    mutationFn: async ({ productId, file }) => {
      const blob = await compressToWebp(file);          // before signing: fail early, upload nothing
      const signature = await shopApi.mediaSignature();
      const uploaded = await uploadToCloudinary(blob, signature);
      return productApi.setImage(productId, { imageUrl: uploaded.secure_url, imagePublicId: uploaded.public_id });
    },
    onSuccess: () => refreshCatalog(client),
  });
}
