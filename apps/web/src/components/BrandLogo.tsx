/**
 * The Q logo (navy ring, gold tail) on a white rounded tile. The ring is the same navy as the admin
 * sidebar and the inspector header, so on those it needs the tile to stay visible.
 * `size` is the tile's side in px.
 */
export function BrandLogo({ size = 32, className = '' }: { size?: number; className?: string }) {
    return (
        <span
            className={`inline-flex flex-shrink-0 items-center justify-center rounded-lg bg-white shadow-sm ${className}`}
            style={{ width: size, height: size }}
        >
            <img
                src="/icons/logo.png"
                alt="CTQ Audit"
                width={Math.round(size * 0.68)}
                height={Math.round(size * 0.68)}
                className="select-none"
                draggable={false}
            />
        </span>
    );
}
