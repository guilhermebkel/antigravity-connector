const PNG_SIGNATURE = Buffer.from("89504e470d0a1a0a", "hex");

export class PngSignatureUtil {
  static hasPngSignature(bytes: Uint8Array): boolean {
    const head = Buffer.from(bytes.subarray(0, PNG_SIGNATURE.length));
    return head.equals(PNG_SIGNATURE);
  }
}
