export const MAX_PSD_BYTES = 500 * 1024 * 1024;
export function validatePsdFile(name: string, size: number) {
  if (!/\.(?:psd|psdt)$/i.test(name)) throw new Error('Only Photoshop (.psd or .psdt) files are supported.');
  if (size < 26) throw new Error('This file is empty or incomplete. Choose a valid PSD.');
  if (size > MAX_PSD_BYTES) throw new Error('This file exceeds the 500 MB limit.');
}
// Read the PSD header only. Layer detection and composite rendering belong in the rendering adapter.
export function parsePsdHeader(buffer: ArrayBuffer) {
  if (buffer.byteLength < 26) throw new Error('The PSD header is incomplete.');
  const view = new DataView(buffer);
  if (view.getUint32(0) !== 0x38425053 || view.getUint16(4) !== 1) throw new Error('Invalid PSD signature. Export a standard Photoshop PSD file.');
  for (let i = 6; i < 12; i++) if (view.getUint8(i) !== 0) throw new Error('The PSD header is damaged.');
  const channels = view.getUint16(12), height = view.getUint32(14), width = view.getUint32(18);
  if (channels < 1 || channels > 56 || !width || !height || width > 30000 || height > 30000) throw new Error('The PSD has unsupported dimensions or channels.');
  if (![1, 8, 16, 32].includes(view.getUint16(22))) throw new Error('The PSD has an unsupported bit depth.');
  if (![0, 1, 2, 3, 4, 7, 8, 9].includes(view.getUint16(24))) throw new Error('The PSD has an unsupported color mode.');
  return { width, height };
}
