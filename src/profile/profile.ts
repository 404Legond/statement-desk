import { useEffect, useState } from "react";

export type Profile = { displayName: string; workspaceName: string };
const KEY = "sd.profile.v1";
const EVT = "sd-profile-change";
export const DEFAULT_PROFILE: Profile = { displayName: "", workspaceName: "" };

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const p = JSON.parse(raw);
    return {
      displayName: typeof p.displayName === "string" ? p.displayName : "",
      workspaceName: typeof p.workspaceName === "string" ? p.workspaceName : "",
    };
  } catch { return { ...DEFAULT_PROFILE }; }
}

export function saveProfile(p: Profile) {
  const clean = { displayName: p.displayName.trim().slice(0, 60), workspaceName: p.workspaceName.trim().slice(0, 60) };
  try { localStorage.setItem(KEY, JSON.stringify(clean)); } catch { /* storage unavailable */ }
  window.dispatchEvent(new CustomEvent(EVT));
}

export function firstName(name: string): string { return name.trim().split(/\s+/)[0] ?? ""; }

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  const s = parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0];
  return s.toUpperCase();
}

export function useProfile(): Profile {
  const [p, setP] = useState<Profile>(loadProfile);
  useEffect(() => {
    const on = () => setP(loadProfile());
    window.addEventListener(EVT, on);
    window.addEventListener("storage", on);
    return () => { window.removeEventListener(EVT, on); window.removeEventListener("storage", on); };
  }, []);
  return p;
}
