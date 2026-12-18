"use client";

import { useSyncExternalStore } from "react";

export type Lang = "hi" | "en";
const KEY = "lantern.lang";

const strings = {
  hi: {
    signInTitle: "साइन इन करें",
    username: "यूज़रनेम",
    password: "पासवर्ड",
    signIn: "साइन इन",
    signingIn: "साइन इन हो रहा है…",
    wrongCredentials: "यूज़रनेम या पासवर्ड गलत है",
    offline: "इंटरनेट नहीं है। फिर से कोशिश करें।",
    unknownError: "कुछ गलत हुआ। फिर से कोशिश करें।",
    loading: "लोड हो रहा है…",
    signOut: "साइन आउट",
    noAccess: "इस खाते को अभी अनुमति नहीं है। अपने कोऑर्डिनेटर से बात करें।",
    caretaker: "केयरटेकर",
    volunteer: "वॉलंटियर",
    coordinator: "कोऑर्डिनेटर",
    shelter: "शेल्टर",
    comingSoon: "यह स्क्रीन जल्द आ रही है।",
    notOfficial: "स्वयंसेवी तालमेल का साधन। यह सरकारी ऐप नहीं है।",
    otherLang: "English",
  },
  en: {
    signInTitle: "Sign in",
    username: "Username",
    password: "Password",
    signIn: "Sign in",
    signingIn: "Signing in…",
    wrongCredentials: "Wrong username or password",
    offline: "No internet. Try again.",
    unknownError: "Something went wrong. Try again.",
    loading: "Loading…",
    signOut: "Sign out",
    noAccess: "This account has no access yet. Talk to your coordinator.",
    caretaker: "Caretaker",
    volunteer: "Volunteer",
    coordinator: "Coordinator",
    shelter: "Shelter",
    comingSoon: "This screen is coming soon.",
    notOfficial: "A volunteer coordination tool. Not an official government app.",
    otherLang: "हिंदी",
  },
} as const;

const listeners = new Set<() => void>();

export function setLang(lang: Lang) {
  localStorage.setItem(KEY, lang);
  listeners.forEach((notify) => notify());
}

/** Hindi by default (spec 02); the choice is kept on the phone. */
export function useLang(): Lang {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => (localStorage.getItem(KEY) === "en" ? "en" : "hi"),
    () => "hi",
  );
}

export function useT() {
  return strings[useLang()];
}
