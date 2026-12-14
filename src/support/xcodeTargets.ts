import type { XcodeProject } from 'expo/config-plugins';

const unquote = (value: unknown) => String(value).replace(/^"(.*)"$/, '$1');

/**
 * Finds a native target by name. The xcode package writes names it adds in quotes, and Xcode
 * quotes names with characters such as `-`, so both lookups it offers miss them after a reparse.
 */
export function findNativeTargetKey(project: XcodeProject, name: string): string | null {
  const targets: Record<string, unknown> = project.hash.project.objects.PBXNativeTarget ?? {};
  const key = Object.keys(targets).find((k) => {
    const target = targets[k];
    return (
      !k.endsWith('_comment') &&
      typeof target === 'object' &&
      target !== null &&
      unquote((target as { name?: unknown }).name) === name
    );
  });
  return key ?? null;
}
