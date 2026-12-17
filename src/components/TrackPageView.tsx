"use client";
import { useEffect } from "react";
import { reportPageView } from "@/lib/track";

/** Counts a visit to this page (home or an experiment) for /admin; renders nothing. */
export function TrackPageView() {
  useEffect(() => reportPageView(), []);
  return null;
}
