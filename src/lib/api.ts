import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type { AnalysisResult } from '@/core/types';

export type AnalyzeBody =
  | { kind: 'photo'; image: string; mediaType: 'image/jpeg'; hint?: string; check?: true }
  | { kind: 'text'; text: string };

export type AnalyzeResponse = AnalysisResult & { ms: number };

/**
 * The web app calls its own origin. Phones call the deployed site, set with
 * EXPO_PUBLIC_API_URL or `extra.apiUrl` in app.json.
 */
export function apiBase(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  if (Platform.OS === 'web') return '';
  const fromConfig = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;
  return (fromConfig ?? '').replace(/\/$/, '');
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function analyze(body: AnalyzeBody, signal?: AbortSignal): Promise<AnalyzeResponse> {
  let res: Response;
  try {
    res = await fetch(`${apiBase()}/api/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }
  const data = (await res.json().catch(() => null)) as (AnalyzeResponse & { error?: string }) | null;
  if (!res.ok || !data) {
    throw new ApiError(data?.error ?? 'Something went wrong. Please try again.', res.status);
  }
  return data;
}
