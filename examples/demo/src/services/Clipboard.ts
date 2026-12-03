import * as ExpoClipboard from 'expo-clipboard';

export function copyToClipboard(content: string): void {
  void ExpoClipboard.setStringAsync(content);
}
