---
layout: default
title: use-global-hook
---

# @znemz/use-global-hook

[![npm version](https://img.shields.io/npm/v/@znemz/use-global-hook.svg)](https://www.npmjs.com/package/@znemz/use-global-hook)
[![tests](https://github.com/brickhouse-tech/use-global-hook/actions/workflows/tests.yml/badge.svg)](https://github.com/brickhouse-tech/use-global-hook/actions/workflows/tests.yml)
[![GitHub stars](https://img.shields.io/github/stars/brickhouse-tech/use-global-hook.svg?style=social)](https://github.com/brickhouse-tech/use-global-hook)

**Easy state management for React using hooks, built on `useSyncExternalStore`.**

No Redux. No Context boilerplate. Just a hook that shares state across components.

## Install

```bash
npm install @znemz/use-global-hook
```

## Quick Start

```javascript
import React from 'react';
import useGlobalHook from '@znemz/use-global-hook';

const initialState = {
  counter: 0,
};

const actions = {
  addToCounter: (store, amount) => {
    const newCounterValue = store.state.counter + amount;
    store.setState({ counter: newCounterValue });
  },
};

const useGlobal = useGlobalHook({ React, initialState, actions });

const App = () => {
  const [globalState, globalActions] = useGlobal();
  return (
    <div>
      <p>counter: {globalState.counter}</p>
      <button type="button" onClick={() => globalActions.addToCounter(1)}>
        +1 to global
      </button>
    </div>
  );
};

export default App;
```

## Selecting a slice

By default a component re-renders on every store write. Pass `select` to subscribe to part of the state. The component then re-renders only when that part changes.

```javascript
const Counter = () => {
  const [counter, actions] = useGlobal({ select: (state) => state.counter });
  return <button onClick={() => actions.addToCounter(1)}>{counter}</button>;
};
```

A selector that builds a new object or array on every call needs an equality function, or the component re-renders on every write. `shallow` compares one level of keys:

```javascript
import useGlobalHook, { shallow } from '@znemz/use-global-hook';

const [{ name, email }] = useGlobal({
  select: (state) => ({ name: state.user.name, email: state.user.email }),
  isEqual: shallow,
});
```

`isEqual` defaults to `Object.is`. Inline selectors are fine; there is no need to memoize them.

## Advanced Usage

### `setRef` vs `setState`

Sometimes you need to set a reference and wipe the state clean. Common use cases:

- **Reset / wipe** — clear state without triggering re-renders
- **Tracking DOM elements** — `ref={setRef}`

```javascript
const useGlobal = useGlobalHook({ React, initialState: { data: null } });

// In a component:
const [state, actions] = useGlobal();

// setState merges (like React's setState)
actions.setState({ data: { key: 'value' } });

// setRef replaces the entire reference
actions.setRef({ completely: 'new object' });
```

### Why React Injection?

This library accepts React as a parameter, which allows:

- Support for different React implementations
- Use of alternative hook implementations (e.g. [reinspect](https://github.com/troch/reinspect) for Redux DevTools integration)
- Testing with mock React objects

On React 18 and 19 the hook subscribes through the injected `React.useSyncExternalStore`. If the injected object has no `useSyncExternalStore` (React 16.8 and 17), it falls back to React's official [`use-sync-external-store`](https://www.npmjs.com/package/use-sync-external-store) shim, which imports `react` directly. On those versions the injected React and the `react` your bundler resolves must be the same copy.

### Server rendering

During server rendering the hook reads the store's current state, so data written to the store before `renderToString` is rendered. The store is a module-level singleton. On a server that renders many requests it is shared between them, so keep request-specific data out of it or create the store per request. On hydration the client reads its own store, so fill the client store with the same data before `hydrateRoot` or React reports a mismatch.

## API

### `useGlobalHook({ React, initialState, actions })`

Returns a hook function that provides `[state, actions]` when called in a component.

| Parameter | Type | Description |
|-----------|------|-------------|
| `React` | object | Your React instance |
| `initialState` | object | Initial global state |
| `actions` | object | Action functions receiving `(store, ...args)` |
| `initializer` | function | Called once with the store after it is created |

### `useGlobal()`

| Call | Returns |
|------|---------|
| `useGlobal()` | `[state, actions]` |
| `useGlobal(hookWork)` | `[state, actions, ...hookWork()]` |
| `useGlobal({ select, isEqual, hookWork })` | `[select(state), actions, ...hookWork()]` |

### Store Methods

| Method | Description |
|--------|-------------|
| `store.setState(newState)` | Merge new state and trigger re-renders |
| `store.setRef(newRef)` | Replace state reference and trigger re-renders |
| `store.getState()` | Current state |
| `store.subscribe(listener)` | Call `listener(state)` after every digested write. Returns an unsubscribe function |

Both `setState` and `setRef` take a final `doDigest` argument. Passing `false` writes the state without notifying subscribers.

## Migrating from 1.1.x

Existing code keeps working without changes. `useGlobalHook({ React, initialState, actions, initializer })`, `useGlobal()`, `useGlobal(hookWork)`, `setState`, `setRef` and `doDigest` behave as before. The differences:

- Components subscribe through `useSyncExternalStore`, so concurrent renders (`startTransition`, Suspense) no longer commit components that disagree about the state.
- `use-sync-external-store` is a new runtime dependency. It is used only when the injected React lacks `useSyncExternalStore`.
- `store.listeners` is deprecated. It is now a copy of the subscribers; pushing to it or assigning it does nothing. Use `store.subscribe` instead.

## Contributing

Contributions are welcome! Please open an issue or submit a pull request.

1. Fork the repo
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (using [conventional commits](https://www.conventionalcommits.org/))
4. Push to the branch
5. Open a Pull Request

Tests run against React 18 and React 19. Run `npm run test:setup` once to install the React 19 copy under `test-env/react19`, then `npm test`.

## Sponsor

If you find this project useful, consider [sponsoring @nmccready](https://github.com/sponsors/nmccready) to support ongoing maintenance and development. ❤️

## License

See [LICENSE](./LICENSE) for details.
