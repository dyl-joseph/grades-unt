"use client";

import {
  createContext,
  useContext,
  useReducer,
  useEffect,
  type ReactNode,
} from "react";
import type { CartItem } from "@/lib/types";

interface SavedCoursesState {
  items: CartItem[];
  hydrated: boolean;
}

type SavedCoursesAction =
  | { type: "ADD"; item: CartItem }
  | { type: "REMOVE"; courseId: number }
  | { type: "CLEAR" }
  | { type: "HYDRATE"; items: CartItem[] };

function savedCoursesReducer(
  state: SavedCoursesState,
  action: SavedCoursesAction
): SavedCoursesState {
  switch (action.type) {
    case "ADD":
      if (state.items.some((i) => i.courseId === action.item.courseId))
        return state;
      return { ...state, items: [...state.items, action.item] };
    case "REMOVE":
      return {
        ...state,
        items: state.items.filter((i) => i.courseId !== action.courseId),
      };
    case "CLEAR":
      return { ...state, items: [] };
    case "HYDRATE":
      return { items: action.items, hydrated: true };
    default:
      return state;
  }
}

interface SavedCoursesContextValue {
  items: CartItem[];
  addCourse: (item: CartItem) => void;
  removeCourse: (courseId: number) => void;
  clearCart: () => void;
  isSaved: (courseId: number) => boolean;
}

const SavedCoursesContext = createContext<SavedCoursesContextValue | null>(null);

const STORAGE_KEY = "unt-grades-saved-courses";

const NUMERIC_FIELDS = [
  "courseId", "gradeA", "gradeB", "gradeC", "gradeD", "gradeF",
  "gradeP", "gradeNP", "gradeW", "gradeI", "totalEnroll", "sectionCount",
] as const;

export function parseStoredItems(raw: string | null): CartItem[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is CartItem => {
      if (!item || typeof item !== "object") return false;
      const record = item as Record<string, unknown>;
      return (
        typeof record.prefix === "string" &&
        typeof record.number === "string" &&
        typeof record.title === "string" &&
        (record.gpa === null || (typeof record.gpa === "number" && Number.isFinite(record.gpa))) &&
        NUMERIC_FIELDS.every((field) => typeof record[field] === "number" && Number.isFinite(record[field]))
      );
    });
  } catch {
    return [];
  }
}

export function SavedCoursesProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(savedCoursesReducer, { items: [], hydrated: false });

  useEffect(() => {
    let items: CartItem[] = [];
    try {
      items = parseStoredItems(localStorage.getItem(STORAGE_KEY));
    } catch {
    }
    dispatch({ type: "HYDRATE", items });
  }, []);

  useEffect(() => {
    if (!state.hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items));
    } catch {
    }
  }, [state.hydrated, state.items]);

  const addCourse = (item: CartItem) => dispatch({ type: "ADD", item });
  const removeCourse = (courseId: number) =>
    dispatch({ type: "REMOVE", courseId });
  const clearCart = () => dispatch({ type: "CLEAR" });
  const isSaved = (courseId: number) =>
    state.items.some((i) => i.courseId === courseId);

  return (
    <SavedCoursesContext.Provider
      value={{ items: state.items, addCourse, removeCourse, clearCart, isSaved }}
    >
      {children}
    </SavedCoursesContext.Provider>
  );
}

export function useSavedCourses(): SavedCoursesContextValue {
  const ctx = useContext(SavedCoursesContext);
  if (!ctx) {
    throw new Error(
      "useSavedCourses must be used within SavedCoursesProvider"
    );
  }
  return ctx;
}
