import * as DocumentPicker from 'expo-document-picker';

/** Downloads a JSON file. */
export async function saveJson(name: string, text: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Lets the person pick a JSON file. Null if they cancel. */
export async function pickJson(): Promise<string | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: 'application/json', base64: false });
  if (picked.canceled) return null;
  return (await picked.assets[0]?.file?.text()) ?? null;
}
