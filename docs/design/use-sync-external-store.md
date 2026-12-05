# Design note: subscribe through useSyncExternalStore

Status: implemented in `feat/use-sync-external-store`. Target release: minor (1.2.0).

## Problem

`useGlobal()` registered each component's `useState` setter as a listener inside `useEffect` and returned the mutable `store.state` during render. That shape has five defects under modern React:

1. Concurrent renders read `store.state` directly, so a write that lands while React is mid-render commits a tree where some components show the old value and some the new one (tearing).
2. A write between render and the subscribing effect is caught only by a hand-written `oldState` check.
3. Unsubscribing replaced `store.listeners` while `setState` could be iterating it by index, so the listener after a removed one was skipped.
4. Every consumer re-renders on every write, because there is no way to subscribe to a slice.
5. StrictMode double mounts and SSR were never specified.

React 18 added `useSyncExternalStore` (uSES) for exactly this. It reads a snapshot, checks the snapshot again after a concurrent render, re-renders synchronously on a mismatch, and handles the gap between render and subscribe.

## Data shape

```ts
interface Store<T, A> {
  state: T;                         // the snapshot; replaced, never mutated
  setState(next, isRef?, doDigest?) // merge (or replace) then notify
  setRef(next, doDigest?)
  subscribe(listener): () => void   // new
  getState(): T                     // new
  actions: A;
  listeners: Listener[];            // deprecated, read-only copy
}
```

Listeners live in a `Set`. Deleting from a `Set` during `forEach` is safe, and a listener removed mid-dispatch is not called. That removes defect 3 without copy-on-write arrays.

## Hook shape

```ts
useGlobal()                                   // [state, actions]
useGlobal(hookWork)                           // [state, actions, ...hookWork()]  (unchanged)
useGlobal({ select, isEqual, hookWork })      // [select(state), actions, ...]
```

`subscribe` is bound once per store, so React never re-subscribes. `getSnapshot` is the identity on `store.state`, or with a selector a cached `select(store.state)`. The cache lives in a per-component object held by `useState` and keys on `(state, select)`. When the selection changes but `isEqual(prev, next)` holds, the previous value is returned, so uSES sees no change and skips the render. The cache only ever holds `select(state)` for the inputs it records, so a render React throws away cannot leave a wrong value behind.

`getServerSnapshot` returns `store.state`. That matches the old SSR behavior, where server code that fills the store before `renderToString` sees its data rendered.

## Which useSyncExternalStore

The injected `React` stays the source of hooks. If it has `useSyncExternalStore` (React 18 and 19), that is used. Otherwise the hook falls back to `use-sync-external-store/shim`, React's official backport for 16.8 and 17. The shim imports `react` itself, so on 16.8/17 the injected object is not where the subscription hook comes from. That is the only case where injection is partial.

## Alternatives considered

| Option | Tearing fixed | Selector | Keeps injected React | Cost |
| --- | --- | --- | --- | --- |
| A. uSES, own selector cache (chosen) | yes | yes | yes on 18+, shim on 16.8/17 | shim always bundled |
| B. Keep `useState` listeners, render from React state, copy-on-write listeners | no, each component holds its own copy, so siblings can still disagree in one commit | possible, hand-written | yes | no new dependency |
| C. Call `use-sync-external-store/shim/with-selector` directly | yes | yes | no, it imports `react` and ignores the injected object | shim plus with-selector bundled |
| D. Major version: require React 18, call `React.useSyncExternalStore` only | yes | yes | yes | drops 16.8/17 |

B does not fix the core defect. C breaks the reason injection exists (reinspect, preact/compat). A keeps 1.x compatible. D is smaller and is left as a separate decision, because it drops React 16.8/17 and needs a major version.

## Selector API choice

`useGlobal(hookWork)` already owns the first positional argument, and a selector is also a function, so a positional `useGlobal(select)` cannot be told apart from it. An options object is distinguishable by `typeof`, keeps `hookWork` working, and leaves room for `isEqual`. `shallow` ships as an equality helper for selectors that build objects.
