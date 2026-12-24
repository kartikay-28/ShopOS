import { ImagePlus, Loader2 } from 'lucide-react';
import { useRef, type ChangeEvent } from 'react';
import { messageFor } from '@/api/messages';
import { toast } from '@/components/Toast';
import { useCompressedImageUpload } from './useCompressedImageUpload';

export function thumbnailUrl(imageUrl: string | null): string | null {
  if (!imageUrl) return null;
  if (imageUrl.includes('/upload/') && !imageUrl.includes('/upload/f_auto,')) {
    return imageUrl.replace('/upload/', '/upload/f_auto,q_auto,c_fill,w_128,h_128/');
  }
  return imageUrl;
}

export interface ProductPhotoButtonProps {
  productId: string;
  productName: string;
  imageUrl: string | null;
  size?: 44 | 96;
  disabled?: boolean;
  disabledReason?: string;
  onUploaded?: (imageUrl: string, imagePublicId: string | null) => void;
}

export function ProductPhotoButton({
  productId,
  productName,
  imageUrl,
  size = 44,
  disabled = false,
  disabledReason,
  onUploaded,
}: ProductPhotoButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useCompressedImageUpload();
  const src = thumbnailUrl(imageUrl);
  const blocked = disabled || Boolean(disabledReason) || upload.isPending;

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || blocked) return;
    try {
      const updated = await upload.mutateAsync({ productId, file });
      toast.success('Photo uploaded');
      if (updated.imageUrl) onUploaded?.(updated.imageUrl, updated.imagePublicId);
    } catch (err) {
      toast.error(messageFor(err));
    }
  };

  const dims = size === 96 ? 'size-24' : 'size-11';

  return (
    <div className="inline-flex flex-col items-start">
      <button
        type="button"
        aria-label={src ? `Change photo for ${productName}` : `Add photo for ${productName}`}
        aria-disabled={blocked || undefined}
        aria-busy={upload.isPending || undefined}
        title={disabledReason}
        onClick={() => {
          if (blocked) return;
          inputRef.current?.click();
        }}
        className={`relative flex ${dims} shrink-0 items-center justify-center overflow-hidden rounded-control border border-border-strong bg-muted text-muted-ink transition-colors ${
          blocked ? 'cursor-not-allowed opacity-75' : 'hover:border-primary hover:text-primary'
        }`}
      >
        {upload.isPending ? (
          <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
        ) : src ? (
          <img src={src} alt={productName} className="size-full object-cover" />
        ) : (
          <ImagePlus className={size === 96 ? 'size-7' : 'size-5'} aria-hidden="true" />
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        disabled={blocked}
        onChange={(e) => void handleFile(e)}
      />
      {disabledReason && size === 96 && (
        <span className="mt-1 text-xs text-muted-ink">{disabledReason}</span>
      )}
    </div>
  );
}
