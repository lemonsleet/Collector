/**
 * @collector/core -- platform-free domain layer.
 *
 * Dependency direction: apps/mobile -> @collector/core. Never the other way, and never
 * expo-* / react-native / react imports in here (ARCHITECTURE §10).
 */
export * from "./ai";
export * from "./auth";
export * from "./canonical";
export * from "./entities";
export * from "./export";
export * from "./parsers";
export * from "./platforms";
export * from "./qr";
export * from "./search";
export * from "./sync";
