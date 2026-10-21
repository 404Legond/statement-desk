import QRCode from "qrcode";

/** Render a URL as a high-contrast QR data URL for the pairing modal. */
export async function qrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 280,
    color: { dark: "#17324D", light: "#FFFFFF" },
  });
}
