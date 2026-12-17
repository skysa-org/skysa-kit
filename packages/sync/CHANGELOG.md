# @skysa/sync

## 1.2.0

### Minor Changes

- 53af0ab: An op whose request was aborted counts no attempt. `createSyncEngine` takes a `signal`: once it is aborted, a failed op keeps its attempts and the push starts no further op. The scheduler gives each session's engine its own signal, and `pause` no longer gives every op its attempts back once the run lets go. That release wiped an op given up on for a reason of its own, and could wipe what a run resumed meanwhile had counted (#20, item 3).

### Patch Changes

- @skysa/storage@1.2.0

## 1.1.0

### Patch Changes

- Updated dependencies [fb46ba0]
  - @skysa/storage@1.1.0

## 1.0.0

### Major Changes

- bf5f712: The kit's first stable version, made once skysa-notes ran on it in production (its 3.0.0, 2026-11-12). Nothing changed from 0.2.0, so an app on 0.2.0 moves to 1.0.0 without changing anything.
  
  What changes is what the number promises. From 1.0, a minor is a feature an app can take as it is, and only a major asks anything of an app, so a range of `^1.0.0` takes every version an app can take unchanged. Before 1.0, a minor could ask an app to act.

### Patch Changes

- Updated dependencies [bf5f712]
  - @skysa/storage@1.0.0

## 0.2.0

### Patch Changes

- @skysa/storage@0.2.0

## 0.1.0

### Minor Changes

- e9c06c2: The first release: the layers skysa-notes is built on, moved here with their history, as seven packages at one version.

### Patch Changes

- Updated dependencies [e9c06c2]
  - @skysa/storage@0.1.0
