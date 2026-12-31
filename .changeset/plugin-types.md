---
"@cappa/core": major
---

**Breaking, types only:** the plugin types no longer default to `any`. `PluginDef<TResult, TContext, TData>` is now `PluginDef<TData, TContext>`, `Plugin` takes both after its options, and what is left out is `unknown`. The result of `execute` has to fit `PluginCaptureResult`, or be nothing. The unused `PluginFunction` type is removed.
