/**
 * Public Terms of Use — /terms.
 *
 * The terms users accept before they can post (App Store Guideline 1.2), so,
 * like /privacy, the page stays publicly reachable: no auth, prerendered as
 * real HTML without JavaScript, no data fetching, nothing user-specific or
 * colour-scheme-branched in the template.
 *
 * The "Last updated" line is TERMS_VERSION (shared/utils/terms.ts), the same
 * value acceptance is recorded against. A change to what users agree to
 * bumps it in the same PR, which asks everyone to accept again before their
 * next post; see docs/social/MODERATION.md § Terms of Use.
 * `app/pages/terms.test.ts` pins the commitments Apple looks for.
 */
<script setup lang="ts">
// TERMS_VERSION is auto-imported from shared/utils. A relative import out
// of app/ breaks the production server bundle.
definePageMeta({ layout: 'marketing' })

const { appUrl } = useRuntimeConfig().public

const title = 'Terms of Use'
const description
  = 'The rules for using DR. DUMBBELL: who can use it, your content, '
    + 'community rules, reporting and blocking, and what happens when the rules are broken.'

// Baked in at build time — this page is prerendered. Same trade as `/`.
const origin = (appUrl ?? '').replace(/\/+$/, '')

useSeoMeta({
  title,
  description,
  ogType: 'article',
  ogUrl: origin ? `${origin}/terms` : undefined,
  ogTitle: `${title} · DR. DUMBBELL`,
  ogDescription: description,
})

useHead({ link: origin ? [{ rel: 'canonical', href: `${origin}/terms` }] : [] })

// UTC, so the prerendered HTML and the hydrated page always agree.
const lastUpdated = new Date(`${TERMS_VERSION}T00:00:00Z`).toLocaleDateString('en-US', {
  timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric',
})

const CONTACT = 'graves.saul@gmail.com'
</script>

<template>
  <article class="mx-auto w-full max-w-column px-6 py-12 lg:px-10">
    <h1 class="text-large-title font-bold tracking-tight">Terms of Use</h1>
    <p class="mt-2 text-footnote tnum text-label-tertiary">Last updated: {{ lastUpdated }}</p>

    <p class="mt-6 text-body leading-relaxed text-label-secondary">
      These terms are the agreement between you and DR. DUMBBELL ("we", "us")
      for using the web app and the iOS app. By creating an account or using
      the app, you agree to them. Before you post or write anything other
      people can see, the app asks you to accept them. How we handle your data
      is covered separately in our
      <NuxtLink to="/privacy" class="text-tint hover:underline">Privacy Policy</NuxtLink>.
    </p>

    <section class="mt-10">
      <h2 class="text-title3 font-semibold">Who can use the app</h2>
      <p class="mt-3 text-body leading-relaxed text-label-secondary">
        You must be at least 13 years old to use DR. DUMBBELL. If you are under
        the age of legal adulthood where you live, you may use the app only
        with the permission of a parent or guardian, who agrees to these terms
        on your behalf.
      </p>
    </section>

    <section class="mt-10">
      <h2 class="text-title3 font-semibold">Your account</h2>
      <p class="mt-3 text-body leading-relaxed text-label-secondary">
        Your account is for you alone. Keep your sign-in details to yourself,
        and tell us if you think someone else has used your account. You are
        responsible for what happens under it. Don't choose a name or username
        that pretends to be someone else. You can delete your account at any
        time from Settings&nbsp;→ Delete&nbsp;Account.
      </p>
    </section>

    <section class="mt-10">
      <h2 class="text-title3 font-semibold">Your content</h2>
      <div class="mt-3 space-y-4 text-body leading-relaxed text-label-secondary">
        <p>
          Your workouts are only ever yours: nobody else can see your sessions,
          sets, weights or notes. What you share is what you post. Your
          content means the posts, photos, bio, username and reactions you
          add, which other people can see depending on your privacy settings.
        </p>
        <p>
          You keep ownership of your content. By posting it, you give us a
          worldwide, non-exclusive, royalty-free licence to store, copy,
          resize and display it, only to run the app: showing it to the
          people your settings allow. The licence ends when you delete the
          content or your account. One exception: if someone reported one of
          your posts, a copy of its text stays with the report for moderation
          until your account is deleted.
        </p>
        <p>
          Only post content you have the right to share. You are responsible
          for what you post.
        </p>
      </div>
    </section>

    <section class="mt-10">
      <h2 class="text-title3 font-semibold">Community rules</h2>
      <div class="mt-3 space-y-4 text-body leading-relaxed text-label-secondary">
        <p class="font-semibold text-label">
          There is no tolerance for objectionable content or abusive users.
        </p>
        <p>Don't post, send or put in your profile anything that:</p>
        <ul class="list-disc space-y-2 pl-5">
          <li>harasses, bullies, threatens or intimidates anyone;</li>
          <li>attacks people for their race, ethnicity, religion, sex, gender, sexual orientation, disability or any other part of who they are;</li>
          <li>is sexually explicit or contains nudity;</li>
          <li>sexualises or endangers minors in any way;</li>
          <li>shows or encourages violence, self-harm or dangerous training or eating practices;</li>
          <li>is spam, a scam, or advertising;</li>
          <li>pretends to be another person or organisation;</li>
          <li>shares someone else's private information without their permission;</li>
          <li>infringes someone else's copyright or other rights, or is otherwise illegal.</li>
        </ul>
        <p>
          Reports are reviewed within 24 hours. Content that breaks these rules
          is removed, and the account that posted it can be removed.
        </p>
      </div>
    </section>

    <section class="mt-10">
      <h2 class="text-title3 font-semibold">Reporting and blocking</h2>
      <p class="mt-3 text-body leading-relaxed text-label-secondary">
        You can report any post you can see, or any user, from the app. The
        person you report is not told.
        You can also block any user. Once you block someone, neither of you
        sees the other anywhere in the app, any follow between you is removed,
        and they are not told.
      </p>
    </section>

    <section class="mt-10">
      <h2 class="text-title3 font-semibold">What we do about violations</h2>
      <p class="mt-3 text-body leading-relaxed text-label-secondary">
        We review every report within 24 hours. When content breaks the
        community rules, we remove it. Depending on how serious the violation
        is, we may also suspend or permanently remove the account that posted
        it, without notice. We may act on content we find ourselves, not only
        on reports, and we may report content to law enforcement where the law
        requires it or someone's safety is at risk.
      </p>
    </section>

    <section class="mt-10">
      <h2 class="text-title3 font-semibold">Fitness disclaimer</h2>
      <p class="mt-3 text-body leading-relaxed text-label-secondary">
        DR. DUMBBELL is a tool for tracking your training. It is not medical
        advice, and its programs and exercises are general, not tailored to
        you. Talk to a doctor before starting a new exercise program,
        especially if you have a health condition or injury. Stop exercising
        and seek medical help if you feel pain, dizziness or shortness of
        breath. You train at your own risk, and the app is provided as is.
      </p>
    </section>

    <section class="mt-10">
      <h2 class="text-title3 font-semibold">Termination</h2>
      <p class="mt-3 text-body leading-relaxed text-label-secondary">
        You can stop using the app and delete your account at any time. We may
        suspend or end your access if you break these terms, and we may change
        or stop offering the app. If we remove your account, your content is
        deleted with it.
      </p>
    </section>

    <section class="mt-10">
      <h2 class="text-title3 font-semibold">Changes to these terms</h2>
      <p class="mt-3 text-body leading-relaxed text-label-secondary">
        If these terms change, we will post the updated version here and revise
        the date at the top of the page. If a change affects what you agree to,
        the app will ask you to accept the new terms before you next post.
      </p>
    </section>

    <section class="mt-10">
      <h2 class="text-title3 font-semibold">Contact</h2>
      <p class="mt-3 text-body leading-relaxed text-label-secondary">
        Questions about these terms, or a report you'd rather send by email,
        can go to
        <a :href="`mailto:${CONTACT}`" class="text-tint hover:underline">{{ CONTACT }}</a>.
      </p>
    </section>
  </article>
</template>
