"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import ThemeToggle from "./ThemeToggle";
import SearchBar from "./SearchBar";
import BookmarkIcon from "./BookmarkIcon";

export default function Navbar() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <nav aria-label="Main navigation" className={`site-nav sticky top-0 z-50 border-b border-ui-border bg-ui-page ${scrolled ? "is-scrolled" : ""}`}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-5 px-5">
        <Link
          href="/"
          className="shrink-0 select-none text-[34px] font-bold text-ui-accent"
        >
          UNT Grades
        </Link>
        {!isHome && (
          <div className={`hidden max-w-md flex-1 transition-all duration-300 sm:block ${scrolled ? "max-h-0 opacity-0" : "max-h-12 opacity-100"}`}>
            <SearchBar key={pathname} compact />
          </div>
        )}
        <div className="nav-actions flex items-center gap-4">
          <BookmarkIcon />
          <ThemeToggle />
        </div>
      </div>
      {!isHome && (
        <div className={`px-4 py-2 transition-all duration-300 sm:hidden ${scrolled ? "max-h-0 overflow-hidden border-t-0 py-0 opacity-0" : "max-h-20 opacity-100"}`}>
          <SearchBar key={pathname} compact />
        </div>
      )}
    </nav>
  );
}
