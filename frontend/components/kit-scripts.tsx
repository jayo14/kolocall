"use client";

import { useEffect } from "react";

const KIT_SCRIPTS = [
  "/assets/parts/nav.js",
  "/assets/system.js",
  "/assets/motion/motion.js",
  "/assets/layout/layout.js",
  "/assets/architecture/architecture.js",
];

export function KitScripts() {
  useEffect(() => {
    for (const src of KIT_SCRIPTS) {
      if (document.querySelector(`script[src="${src}"]`)) continue;
      const s = document.createElement("script");
      s.type = "module";
      s.src = src;
      s.async = false;
      document.body.append(s);
    }
  }, []);

  return null;
}
