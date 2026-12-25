"use client";

import * as React from "react";
import { ChevronRight, Download, Share } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { useToast } from "@/components/lifeos/toast";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

function isStandaloneDisplay(): boolean {
  if (typeof window === "undefined") return false;
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches;
  const iosStandalone = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return standalone || iosStandalone;
}

export function InstallLifevelsRow({ variant = "row" }: { variant?: "row" | "mobile" | "desktop" }) {
  const [installed, setInstalled] = React.useState(true);
  const [ios, setIos] = React.useState(false);
  const [promptEvent, setPromptEvent] = React.useState<BeforeInstallPromptEvent | null>(null);
  const [showHowTo, setShowHowTo] = React.useState(false);
  const toast = useToast();

  React.useEffect(() => {
    setInstalled(isStandaloneDisplay());
    setIos(isIosDevice());

    const media = window.matchMedia("(display-mode: standalone)");
    const onDisplayChange = () => setInstalled(isStandaloneDisplay());
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };

    media.addEventListener("change", onDisplayChange);
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      media.removeEventListener("change", onDisplayChange);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  const handleInstall = async () => {
    if (ios || !promptEvent) {
      setShowHowTo((value) => !value);
      return;
    }
    const prompt = promptEvent;
    setPromptEvent(null);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
        toast.success("Lifevels installed.");
      }
    } catch {
      setShowHowTo(true);
    }
  };

  const row = (
    <div className="overflow-hidden rounded-lg border border-border bg-bg">
      <button
        type="button"
        onClick={handleInstall}
        aria-expanded={showHowTo}
        className="flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left text-[14px] text-text transition-colors duration-150 ease-out hover:bg-bg-subtle active:bg-bg-subtle md:px-3 md:py-2.5 md:text-[13px] lg:min-h-0"
      >
        <Download
          className="h-4 w-4 shrink-0 text-text-muted"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate">Install Lifevels</span>
        <span className="max-w-[45%] shrink-0 truncate text-right text-[12px] text-text-muted">
          {ios ? "Add to Home Screen" : "Add to your device"}
        </span>
        <ChevronRight
          className="-mr-1 h-4 w-4 shrink-0 text-text-muted/70"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </button>
      {showHowTo ? (
        <div className="border-t border-border bg-bg-subtle px-4 py-3 text-[12px] leading-relaxed text-text-muted md:px-3">
          {ios ? (
            <p className="flex items-start gap-2">
              <Share
                className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                Tap the Share button in Safari, then choose{" "}
                <span className="font-medium text-text">Add to Home Screen</span>.
              </span>
            </p>
          ) : (
            <p>
              Open your browser menu and choose{" "}
              <span className="font-medium text-text">Install app</span> or{" "}
              <span className="font-medium text-text">Add to Home Screen</span>.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );

  if (variant === "mobile") {
    return (
      <section>
        <h2 className="mb-2 px-1 text-[12px] font-medium text-text-muted">App</h2>
        {row}
      </section>
    );
  }

  if (variant === "desktop") {
    return (
      <Section title="App" description="Install Lifevels on this device.">
        <div className="max-w-[640px]">{row}</div>
      </Section>
    );
  }

  return row;
}
