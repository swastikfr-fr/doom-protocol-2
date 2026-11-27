"use client";

import { useCallback, useEffect, useState } from "react";
import Intro from "@/components/Intro";
import ChatApp from "@/components/ChatApp";

const SEEN_KEY = "doom-protocol.intro-seen";

export default function Page() {
  // "boot" renders only black for one frame so server and client markup match,
  // then we decide between the intro and (for a reload within the session) the chat.
  const [phase, setPhase] = useState("boot");
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {
      /* storage blocked */
    }
    setPhase(seen ? "chat" : "intro");
  }, []);

  const enterChat = useCallback(() => {
    try {
      window.sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* storage blocked */
    }
    setPhase("chat");
  }, []);

  const replayIntro = useCallback(() => setPhase("intro"), []);

  if (phase === "boot") return null;
  if (phase === "intro") return <Intro onEnter={enterChat} defaultReduced={reduced} />;
  return <ChatApp onReplayIntro={replayIntro} />;
}
