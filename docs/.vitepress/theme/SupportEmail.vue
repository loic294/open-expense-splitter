<script setup lang="ts">
import { onMounted, ref } from "vue";
import { revealSupportEmail } from "../../../shared/supportEmail";

const email = ref("");
const ready = ref(false);
onMounted(() => { ready.value = true; });
</script>

<template>
  <div>
    <button
      type="button"
      class="VPButton medium brand"
      :disabled="!ready"
      :aria-expanded="!!email"
      aria-controls="support-address"
      @click="email = revealSupportEmail()"
    >Reveal support email</button>
    <p id="support-address" aria-live="polite">
      <a v-if="email" :href="`mailto:${email}`" style="overflow-wrap: anywhere">{{ email }}</a>
    </p>
    <noscript><p>Enable JavaScript to reveal the email, or use the GitHub link below for non-private questions.</p></noscript>
  </div>
</template>
