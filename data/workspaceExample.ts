export const workspaceExample = `diff --git a/work/s6-before.tsx b/work/s6-after.tsx
index 8f98ca6..a39ffa4 100644
--- a/work/s6-before.tsx
+++ b/work/s6-after.tsx
@@ -1,8 +1,11 @@
 import { useEffect } from "react";
${" "}
-export function SearchPanel({ query }) {
+export function SearchPanel({ query }: any) {
   useEffect(() => {
-    document.title = "Search";
+    document.title = query;
+  }, []);
+  useEffect(() => {
+    console.log(query);
   }, []);
   return <strong>{query}</strong>;
 }`;
