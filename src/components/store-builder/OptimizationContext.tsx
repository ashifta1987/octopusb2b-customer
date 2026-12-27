"use client";
import { createContext } from "react";
import type { Draft } from "@/lib/store-builder";
export const OptimizationContext = createContext<{
  scope: string;
  revision: number;
  ready: boolean;
  accept: (revision: number, next: Draft) => boolean;
} | null>(null);
