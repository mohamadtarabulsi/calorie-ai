import { Asset } from 'expo-asset';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/** Long edge sent to the model. Enough detail to tell foods apart, about 1,000 image tokens. */
export const ANALYSIS_EDGE = 1024;
/** Long edge of the thumbnail kept in the log. */
export const THUMB_EDGE = 144;

export type PreparedPhoto = {
  /** For showing the photo on screen. */
  uri: string;
  /** JPEG sent to the server. */
  base64: string;
  /** Small JPEG data URI saved with the meal. */
  thumbnail: string;
};

async function resized(uri: string, width: number, height: number, edge: number, compress: number) {
  const ctx = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > edge) {
    ctx.resize(width >= height ? { width: edge } : { height: edge });
  }
  const ref = await ctx.renderAsync();
  return ref.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
}

export async function preparePhoto(uri: string, width: number, height: number): Promise<PreparedPhoto> {
  const big = await resized(uri, width, height, ANALYSIS_EDGE, 0.75);
  const small = await resized(uri, width, height, THUMB_EDGE, 0.6);
  if (!big.base64 || !small.base64) throw new Error('Could not read the photo.');
  return { uri: big.uri, base64: big.base64, thumbnail: `data:image/jpeg;base64,${small.base64}` };
}

export type PickedPhoto = { uri: string; width: number; height: number };

/** Opens the camera or the photo library. Returns null if the person cancels. */
export async function pickPhoto(source: 'camera' | 'library'): Promise<PickedPhoto | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('Camera access is off. Turn it on in Settings to take a photo.');
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, exif: false };
  const result =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets[0]) return null;
  const { uri, width, height } = result.assets[0];
  return { uri, width, height };
}

/** Prepares a bundled sample photo the same way as a real one. */
export async function prepareAsset(module: number): Promise<PreparedPhoto> {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  return preparePhoto(asset.localUri ?? asset.uri, asset.width ?? ANALYSIS_EDGE, asset.height ?? ANALYSIS_EDGE);
}
