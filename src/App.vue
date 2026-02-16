<script setup lang="ts">
import { computed } from 'vue'
import HostApp from './components/HostApp.vue'
import PlayerApp from './components/PlayerApp.vue'

// Role detection: ?host=true in URL → Host view, otherwise → Player view
const isHost = computed(() => {
  const params = new URLSearchParams(window.location.search)
  return params.get('host') === 'true'
})
</script>

<template>
  <HostApp v-if="isHost" />
  <PlayerApp v-else />
</template>
