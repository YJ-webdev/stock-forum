"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  BellIcon,
  LogOutIcon,
  User as UserIcon,
  TextAlignJustify as MenuButton,
  Settings,
  ShieldCogCorner,
  RotateCcwClock,
} from "lucide-react";
import { TbUser } from "react-icons/tb";

import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import type { User } from "@/types/user";
import { resolveLanguage } from "@/lib/data/languages";
import { NAVBAR_LABELS } from "@/lib/data/translations";

import { ModeToggle, ModeToggleContent, useModeToggle } from "./mode-toggle";
import SearchInput from "./search-input";

import { handleSignOut } from "../actions/auth";
import { getUnreadNotificationCount } from "../actions/notification";

import dynamic from "next/dynamic";

const LoginDialog = dynamic(() =>
  import("./log-in-dialog").then((module) => module.LoginDialog),
);

interface NavbarProps {
  onOpenSearch: () => void;
  onTogglePanel: () => void;
  onAccount: () => void;
  onNotification: () => void;
  onHistory: () => void;
  user: User | null;
}

interface UserMenuProps {
  user: User | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSignOut?: () => Promise<void>;
  onLoginClick: () => void;

  onAccount: () => void;
  onNotification: () => void;
  onHistory: () => void;
}

function getInitials(user: User) {
  const initials = user.name
    ?.trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return initials || user.email?.slice(0, 2).toUpperCase() || "U";
}

export function Navbar({
  onOpenSearch,
  onTogglePanel,
  onAccount,
  onNotification,
  onHistory,
  user,
}: NavbarProps) {
  const language = resolveLanguage(user?.language);
  const labels = NAVBAR_LABELS[language];

  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  function closeNavbarOverlays() {
    setIsSearchOpen(false);
    setIsLoginOpen(false);
    setIsUserMenuOpen(false);
  }

  function handleSearchOpenChange(open: boolean) {
    if (open) {
      onOpenSearch();
      setIsLoginOpen(false);
      setIsUserMenuOpen(false);
    }

    setIsSearchOpen(open);
  }

  function handleUserMenuOpenChange(open: boolean) {
    if (open) {
      setIsSearchOpen(false);
      setIsLoginOpen(false);
    }

    setIsUserMenuOpen(open);
  }

  function handleLoginClick() {
    setIsSearchOpen(false);
    setIsUserMenuOpen(false);
    setIsLoginOpen(true);
  }

  function handlePanelAction(action: () => void) {
    closeNavbarOverlays();
    action();
  }

  return (
    <nav
      aria-label={labels.navbar}
      className="
        fixed inset-x-0 top-0 z-30
        flex h-18 items-center justify-between
        border-b border-gray-100 bg-white
        dark:border-zinc-800 dark:bg-zinc-900
      "
    >
      {isSearchOpen && (
        <button
          type="button"
          aria-label={labels.close_search}
          className="absolute inset-0 z-10 cursor-default "
          onClick={() => handleSearchOpenChange(false)}
        />
      )}

      <button
        type="button"
        onClick={() => handlePanelAction(onTogglePanel)}
        aria-label={labels.toggle_sidebar}
        className="
          m-2 shrink-0 cursor-pointer
          rounded-md p-2.5 transition md:m-4
        "
      >
        <MenuButton
          className="size-5 text-foreground"
          strokeWidth={1.5}
          aria-hidden="true"
        />
      </button>

      <div className="relative z-20 mx-auto min-w-0 max-w-xl flex-1">
        <SearchInput
          isOpen={isSearchOpen}
          onOpenChange={handleSearchOpenChange}
        />
      </div>

      <div className="mx-4 flex shrink-0 items-center">
        <UserMenu
          user={user}
          isOpen={isUserMenuOpen}
          onOpenChange={handleUserMenuOpenChange}
          onSignOut={handleSignOut}
          onLoginClick={handleLoginClick}
          onAccount={() => handlePanelAction(onAccount)}
          onNotification={() => handlePanelAction(onNotification)}
          onHistory={() => handlePanelAction(onHistory)}
        />

        {!user && (
          <div className="hidden items-center sm:flex">
            <ModeToggle />
          </div>
        )}
      </div>

      {isLoginOpen && (
        <LoginDialog isOpen={isLoginOpen} setIsOpen={setIsLoginOpen} />
      )}
    </nav>
  );
}

export default function UserMenu({
  user,
  isOpen,
  onOpenChange,
  onSignOut,
  onLoginClick,
  onAccount,
  onHistory,
  onNotification,
}: UserMenuProps) {
  const router = useRouter();

  const language = resolveLanguage(user?.language);
  const labels = NAVBAR_LABELS[language];

  const [isPending, startTransition] = useTransition();
  const [unreadCount, setUnreadCount] = useState(0);

  const userId = user?.id;
  const mode = useModeToggle();

  useEffect(() => {
    setUnreadCount(0);

    if (!userId) return;

    let cancelled = false;
    let fetching = false;

    async function checkUnread() {
      if (cancelled || fetching || document.hidden || !navigator.onLine) {
        return;
      }

      fetching = true;

      try {
        const count = await getUnreadNotificationCount();

        if (!cancelled) {
          setUnreadCount(count);
        }
      } catch (error) {
        console.error("Failed to load unread notification count:", error);
      } finally {
        fetching = false;
      }
    }

    function handleReturn() {
      void checkUnread();
    }

    void checkUnread();

    const intervalId = window.setInterval(() => {
      void checkUnread();
    }, 300_000);

    document.addEventListener("visibilitychange", handleReturn);
    window.addEventListener("online", handleReturn);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleReturn);
      window.removeEventListener("online", handleReturn);
    };
  }, [userId]);

  function handleSignOutClick() {
    if (isPending || !onSignOut) return;

    startTransition(async () => {
      await onSignOut();
      onOpenChange(false);
      router.refresh();
    });
  }

  if (!user) {
    return (
      <Button
        variant="default"
        onClick={onLoginClick}
        aria-label={labels.login}
        className="
          -ml-2.75 -mr-2 flex cursor-pointer items-center
          bg-transparent hover:bg-transparent
        "
      >
        <TbUser
          className="size-6 text-zinc-700 dark:text-zinc-200"
          strokeWidth={1.5}
          aria-hidden="true"
        />
      </Button>
    );
  }

  const initials = getInitials(user);

  return (
    <DropdownMenu open={isOpen} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        className="
          relative isolate flex cursor-pointer
          items-center gap-2 rounded-full md:mr-2
        "
        aria-label={
          unreadCount > 0
            ? labels.unread_menu.replace(
                "{count}",
                unreadCount.toLocaleString(language),
              )
            : labels.user_menu
        }
      >
        {unreadCount > 0 && (
          <div
            aria-hidden="true"
            className="
              absolute top-1.5 -left-1 z-10
              size-2.5 rounded-full bg-[#2474ed]
              outline-3 outline-white dark:outline-zinc-900
            "
          />
        )}

        <Avatar aria-hidden="true" className="size-12">
          {user.image && <AvatarImage src={user.image} alt="" />}

          <AvatarFallback className="bg-zinc-500 text-lg font-semibold text-white">
            {user.image ? (
              initials
            ) : (
              <UserIcon
                className="size-4 text-zinc-600 dark:text-zinc-100"
                aria-hidden="true"
              />
            )}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="z-60 mt-1 w-56 dark:bg-[#1f1f1f]"
      >
        <DropdownMenuGroup>
          <DropdownMenuItem
            onClick={onNotification}
            className="h-11 cursor-pointer text-[15px]"
          >
            <BellIcon
              className="mr-2 size-4.5"
              strokeWidth={1.5}
              aria-hidden="true"
            />

            {labels.notifications}

            {unreadCount > 0 && (
              <span className="ml-auto text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {unreadCount > 99
                  ? "99+"
                  : unreadCount.toLocaleString(language)}
              </span>
            )}
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={onHistory}
            className="h-11 cursor-pointer text-[15px]"
          >
            <RotateCcwClock
              className="mr-2 size-4.5"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            {labels.history}
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={onAccount}
            className="h-11 cursor-pointer text-[15px]"
          >
            <Settings
              className="mr-2 size-4.5"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            {labels.settings}
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={mode.toggleTheme}
            aria-label={mode.accessibleLabel}
            className="h-11 cursor-pointer gap-3 text-[15px]"
          >
            <ModeToggleContent
              mounted={mode.mounted}
              isDark={mode.isDark}
              label={mode.label}
            />
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={(event) => {
            event.preventDefault();
            handleSignOutClick();
          }}
          disabled={isPending}
          className="cursor-pointer text-[15px]"
        >
          <LogOutIcon
            className="mr-2 size-4.5"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          {isPending ? labels.signing_out : labels.sign_out}
        </DropdownMenuItem>

        {user.role === "ADMIN" && (
          <DropdownMenuItem
            onClick={() => {
              onOpenChange(false);
              router.push("/admin");
            }}
            className="h-11 cursor-pointer text-[15px]"
          >
            <ShieldCogCorner
              className="mr-2 size-4.5"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            {labels.admin}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
