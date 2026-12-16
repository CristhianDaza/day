<template>
  <div role="status" aria-label="Cargando página" class="loading-view">
    <div />
    <div />
    <div />
  </div>
</template>
<style scoped>
.loading-view {
  display: grid;
  gap: var(--gap);
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.loading-view div {
  min-height: 180px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 16px;
}
.loading-view div:first-child {
  min-height: 96px;
  grid-column: 1/-1;
}
@media (max-width: 770px) {
  .loading-view {
    grid-template-columns: 1fr;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .loading-view div {
    animation: pulse 1.2s ease-in-out infinite alternate;
  }
  @keyframes pulse {
    to {
      background: var(--hover);
    }
  }
}
</style>
