declare module "qrcode" {
  type QROptions = { margin?: number; width?: number; errorCorrectionLevel?: string; color?: { dark?: string; light?: string } };
  const QRCode: {
    toDataURL(text: string, options?: QROptions): Promise<string>;
    toString(text: string, options?: QROptions & { type?: "svg" | "utf8" | "terminal" }): Promise<string>;
  };
  export default QRCode;
}
