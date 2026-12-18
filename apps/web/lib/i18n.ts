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
    freeBeds: "खाली बिस्तर",
    open: "खुला",
    full: "भरा",
    closed: "बंद",
    send: (n: number) => `भेजें (${n} खाली)`,
    confirmSame: (n: number) => `वही है: ${n} खाली, पक्का करें`,
    sent: (time: string) => `✓ भेजा गया ${time}`,
    notSent: "भेजा नहीं गया — नेटवर्क मिलते ही अपने आप भेजेंगे",
    rejected: "यह अपडेट स्वीकार नहीं हुआ। फिर से भेजें।",
    nudge: "2 घंटे से अपडेट नहीं। कृपया गिनती पक्की करें।",
    offlineView: (time: string) => `ऑफ़लाइन — आख़िरी जानकारी ${time} की`,
    history: "पिछले अपडेट",
    byYou: "आप",
    byCoordinator: "कोऑर्डिनेटर",
    superseded: "पुराना, लागू नहीं",
    signOutUnsent: "1 अपडेट भेजा नहीं गया। फिर भी साइन आउट करें?",
    justNow: "अभी",
    ago: (h: number, m: number) => (h ? `${h} घंटे ${m} मिनट पहले` : `${m} मिनट पहले`),
    countLabel: "खाली बिस्तरों की गिनती",
    less: "एक कम",
    more: "एक ज़्यादा",
    status: { beds_free: "खाली हैं", few_left: "कुछ ही बचे", full: "भरा", closed: "बंद", stale: "पुरानी जानकारी" },
    locale: "hi-IN",
    list: "सूची",
    map: "नक्शा",
    men: "पुरुष",
    women: "महिला",
    family: "परिवार",
    freeOnly: "सिर्फ़ खाली",
    radius: "दायरा",
    allDelhi: "सब",
    yourLocation: "आपकी जगह",
    gps: "मेरी जगह (GPS)",
    locating: "जगह ढूँढ रहे हैं…",
    locationFailed: "जगह नहीं मिली। नीचे से इलाका चुनें।",
    pickArea: "इलाका चुनें",
    demoLocation: "डेमो जगह: Kashmere Gate",
    demo: "डेमो",
    call: "कॉल करें",
    beds: (n: number) => `${n} बिस्तर`,
    noRecent: "हाल में अपडेट नहीं — पहले कॉल करें",
    lastSaid: (n: number, ago: string) => `पिछली बार ${n} कहा, ${ago}`,
    noneNear: (km: number) => `${km} km में खाली बिस्तर वाला कोई शेल्टर नहीं`,
    showWider: "5 km दिखाएँ",
    fullOrClosed: "भरे / बंद",
    close: "बंद करें",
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
    freeBeds: "free beds",
    open: "Open",
    full: "Full",
    closed: "Closed",
    send: (n: number) => `Send (${n} free)`,
    confirmSame: (n: number) => `Same as before: ${n} free, confirm`,
    sent: (time: string) => `✓ Sent ${time}`,
    notSent: "Not sent yet. It will send when the network is back",
    rejected: "This update was not accepted. Send it again.",
    nudge: "No update for 2 hours. Please confirm the count.",
    offlineView: (time: string) => `Offline. Last loaded at ${time}`,
    history: "Recent updates",
    byYou: "You",
    byCoordinator: "Coordinator",
    superseded: "older, not applied",
    signOutUnsent: "1 update not sent. Sign out anyway?",
    justNow: "just now",
    ago: (h: number, m: number) => (h ? `${h} h ${m} min ago` : `${m} min ago`),
    countLabel: "Number of free beds",
    less: "One fewer",
    more: "One more",
    status: { beds_free: "Beds free", few_left: "Few left", full: "Full", closed: "Closed", stale: "Stale" },
    locale: "en-IN",
    list: "List",
    map: "Map",
    men: "Men",
    women: "Women",
    family: "Family",
    freeOnly: "Has free beds",
    radius: "Radius",
    allDelhi: "All",
    yourLocation: "Your location",
    gps: "My location (GPS)",
    locating: "Finding your location…",
    locationFailed: "Location not available. Pick an area below.",
    pickArea: "Pick an area",
    demoLocation: "Demo location: Kashmere Gate",
    demo: "Demo",
    call: "Call",
    beds: (n: number) => `${n} beds`,
    noRecent: "No recent update — call first",
    lastSaid: (n: number, ago: string) => `last said ${n}, ${ago}`,
    noneNear: (km: number) => `No shelter with free beds within ${km} km`,
    showWider: "Show 5 km",
    fullOrClosed: "Full / Closed",
    close: "Close",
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

type Strings = (typeof strings)[Lang];

/** "just now", "12 min ago", "2 h 5 min ago" in the user's language. */
export function formatAgo(t: Strings, minutes: number | null): string {
  if (minutes === null) return "";
  return minutes < 1 ? t.justNow : t.ago(Math.floor(minutes / 60), minutes % 60);
}
