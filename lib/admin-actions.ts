"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_TTL_SECONDS,
  checkAdminPassword,
  createSessionToken,
  getClientIp,
} from "./admin-auth";
import { clearAttempts, isRateLimited, recordFailedAttempt } from "./admin-rate-limit";

export async function loginAction(formData: FormData): Promise<void> {
  const ip = getClientIp(await headers());

  // Same generic error for wrong password, throttling and missing config.
  if (isRateLimited(ip)) redirect("/admin/login?error=1");

  const ok = await checkAdminPassword(formData.get("password"));
  const token = ok ? await createSessionToken() : null;
  if (!token) {
    recordFailedAttempt(ip);
    redirect("/admin/login?error=1");
  }

  clearAttempts(ip);
  const store = await cookies();
  store.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
    path: "/", // must also cover /api/admin/*
  });
  redirect("/admin");
}

export async function logoutAction(): Promise<void> {
  const store = await cookies();
  store.delete({ name: ADMIN_COOKIE_NAME, path: "/" });
  redirect("/admin/login");
}
