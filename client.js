/**
 * Client half of the boot-animation bundle.
 *
 * Renders a full-screen overlay in the shell.overlay slot on the first page
 * load after the Host process started, then stays out of the way. The overlay
 * is always dismissible and never traps the UI.
 */
window.__ModuleLoader__.load({
  id: 'dsh-launch-screen',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState } = React

    const LAUNCH_KEY = 'dsh.boot-animation.launch-id'
    const DEFAULT_SOUND_KEY = 'dsh.boot-animation.default-sound'
    const LAUNCH_ENDPOINT = 'boot-animation/launch.json'
    const MEDIA_ENDPOINT = 'boot-animation/media/main.mp4'
    const DECIDE_TIMEOUT_MS = 1500
    const START_TIMEOUT_MS = 4000
    const FADE_MS = 350

    const BUTTON_BASE = {
      position: 'absolute',
      borderRadius: 999,
      border: '1px solid rgba(255, 255, 255, 0.25)',
      background: 'rgba(0, 0, 0, 0.45)',
      color: '#fff',
      cursor: 'pointer',
      font: '13px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif',
    }

    function resolveAsset(path) {
      try {
        return new URL(path, document.baseURI).href
      } catch {
        return path
      }
    }

    function readSeenLaunchId() {
      try {
        return window.localStorage.getItem(LAUNCH_KEY)
      } catch {
        return null
      }
    }

    function markLaunchSeen(launchId) {
      try {
        window.localStorage.setItem(LAUNCH_KEY, launchId)
      } catch {
        // No storage: the animation simply plays once per page load.
      }
    }

    function readDefaultSound() {
      try {
        return window.localStorage.getItem(DEFAULT_SOUND_KEY) === 'on'
      } catch {
        return false
      }
    }

    function writeDefaultSound(on) {
      try {
        window.localStorage.setItem(DEFAULT_SOUND_KEY, on ? 'on' : 'off')
      } catch {
        // The preference is session-only when storage is unavailable.
      }
    }

    async function readLaunchId() {
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), DECIDE_TIMEOUT_MS)
      try {
        const response = await fetch(resolveAsset(LAUNCH_ENDPOINT), {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!response.ok) throw new Error(`launch endpoint answered ${response.status}`)
        const payload = await response.json()
        if (!payload || typeof payload.launchId !== 'string' || payload.launchId === '') {
          throw new Error('launch endpoint returned no launchId')
        }
        return payload.launchId
      } finally {
        window.clearTimeout(timer)
      }
    }

    function SpeakerIcon({ muted }) {
      return h(
        'svg',
        {
          width: 20,
          height: 20,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { key: 'body', d: 'M4 9.5h3.2L12 6v12l-4.8-3.5H4z' }),
        muted
          ? [
              h('path', { key: 'x1', d: 'M15.4 9.6l4.4 4.8' }),
              h('path', { key: 'x2', d: 'M19.8 9.6l-4.4 4.8' }),
            ]
          : [
              h('path', { key: 'w1', d: 'M15.2 9.4a4.4 4.4 0 0 1 0 5.2' }),
              h('path', { key: 'w2', d: 'M17.8 7a8 8 0 0 1 0 10' }),
            ],
      )
    }

    function Overlay({ launchId, t, onDone, preview }) {
      const [muted, setMuted] = useState(() => !readDefaultSound())
      const [closing, setClosing] = useState(false)
      const rootRef = useRef(null)
      const videoRef = useRef(null)
      const barRef = useRef(null)
      const closedRef = useRef(false)
      const fadeTimerRef = useRef(0)
      const startTimerRef = useRef(0)

      const finish = useCallback(() => {
        if (closedRef.current) return
        closedRef.current = true
        setClosing(true)
        if (videoRef.current) {
          try {
            videoRef.current.pause()
          } catch {
            // The element may already be torn down.
          }
        }
        fadeTimerRef.current = window.setTimeout(onDone, FADE_MS)
      }, [onDone])

      useEffect(() => {
        const root = rootRef.current
        const video = videoRef.current
        if (root) root.focus()
        if (!video) {
          finish()
          return undefined
        }

        const onPlaying = () => {
          window.clearTimeout(startTimerRef.current)
          if (!preview && launchId) markLaunchSeen(launchId)
        }
        const onTimeUpdate = () => {
          const bar = barRef.current
          const duration = video.duration
          if (!bar || !Number.isFinite(duration) || duration <= 0) return
          const fraction = Math.min(Math.max(video.currentTime / duration, 0), 1)
          bar.style.width = `${fraction * 100}%`
        }
        const onWheel = (event) => {
          event.preventDefault()
        }
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          finish()
        }

        video.addEventListener('playing', onPlaying)
        video.addEventListener('ended', finish)
        video.addEventListener('error', finish)
        video.addEventListener('timeupdate', onTimeUpdate)
        window.addEventListener('wheel', onWheel, { passive: false })
        window.addEventListener('keydown', onKeyDown, true)

        video.muted = muted
        const attempt = video.play()
        if (attempt && typeof attempt.catch === 'function') {
          attempt.catch((error) => {
            console.warn('[boot-animation] playback did not start:', error)
            if (video.muted) {
              finish()
              return
            }
            // Sound-on autoplay is often blocked; keep the animation by muting it.
            video.muted = true
            setMuted(true)
            const retry = video.play()
            if (retry && typeof retry.catch === 'function') {
              retry.catch((retryError) => {
                console.warn('[boot-animation] muted retry did not start:', retryError)
                finish()
              })
            }
          })
        }
        if (!video.paused) onPlaying()

        startTimerRef.current = window.setTimeout(() => {
          if (closedRef.current) return
          console.warn('[boot-animation] video did not start in time; closing')
          finish()
        }, START_TIMEOUT_MS)

        return () => {
          window.clearTimeout(startTimerRef.current)
          window.clearTimeout(fadeTimerRef.current)
          window.removeEventListener('wheel', onWheel)
          window.removeEventListener('keydown', onKeyDown, true)
          video.removeEventListener('playing', onPlaying)
          video.removeEventListener('ended', finish)
          video.removeEventListener('error', finish)
          video.removeEventListener('timeupdate', onTimeUpdate)
        }
      }, [finish, launchId])

      const toggleMuted = () => {
        const video = videoRef.current
        const next = !muted
        setMuted(next)
        if (!video) return
        video.muted = next
        if (!next) {
          const attempt = video.play()
          if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {})
        }
      }

      return h(
        'div',
        {
          ref: rootRef,
          tabIndex: -1,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('label'),
          'data-dsh-boot-animation': '',
          onClick: finish,
          style: {
            position: 'fixed',
            inset: 0,
            zIndex: 2147483000,
            overflow: 'hidden',
            display: 'grid',
            placeItems: 'center',
            background: '#000',
            outline: 'none',
            opacity: closing ? 0 : 1,
            transition: `opacity ${FADE_MS}ms ease`,
            pointerEvents: 'auto',
          },
        },
        [
          h('video', {
            key: 'video',
            ref: videoRef,
            src: resolveAsset(MEDIA_ENDPOINT),
            autoPlay: true,
            muted,
            playsInline: true,
            preload: 'auto',
            disablePictureInPicture: true,
            'aria-hidden': 'true',
            style: {
              width: '100%',
              height: '100%',
              display: 'block',
              objectFit: 'contain',
              background: '#000',
              pointerEvents: 'none',
            },
          }),
          preview
            ? h(
                'div',
                {
                  key: 'badge',
                  style: {
                    position: 'absolute',
                    left: 20,
                    top: 20,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'rgba(0, 0, 0, 0.45)',
                    border: '1px solid rgba(255, 255, 255, 0.25)',
                    color: '#fff',
                    fontSize: 12,
                  },
                },
                t('previewBadge'),
              )
            : null,
          h('div', {
            key: 'progress',
            ref: barRef,
            style: {
              position: 'absolute',
              left: 0,
              bottom: 0,
              width: '0%',
              height: 2,
              background: 'rgba(255, 255, 255, 0.6)',
            },
          }),
          h(
            'button',
            {
              key: 'sound',
              type: 'button',
              'aria-label': muted ? t('soundOn') : t('soundOff'),
              'aria-pressed': !muted,
              onClick: (event) => {
                event.stopPropagation()
                toggleMuted()
              },
              style: {
                ...BUTTON_BASE,
                top: 20,
                right: 20,
                width: 40,
                height: 40,
                display: 'grid',
                placeItems: 'center',
              },
            },
            h(SpeakerIcon, { muted }),
          ),
          h(
            'button',
            {
              key: 'skip',
              type: 'button',
              onClick: (event) => {
                event.stopPropagation()
                finish()
              },
              style: { ...BUTTON_BASE, right: 20, bottom: 20, padding: '8px 14px' },
            },
            t('skip'),
          ),
        ],
      )
    }

    function SettingsItem({ t }) {
      const [enabled, setEnabled] = useState(() => readDefaultSound())
      const [previewing, setPreviewing] = useState(false)

      const toggle = () => {
        const next = !enabled
        setEnabled(next)
        writeDefaultSound(next)
      }

      return h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            padding: '8px 0',
          },
        },
        [
          h('div', { key: 'text', style: { minWidth: 0 } }, [
            h(
              'div',
              {
                key: 'title',
                style: {
                  fontSize: 13,
                  lineHeight: '20px',
                  color: 'var(--dsw-alias-label-primary)',
                },
              },
              t('settingsTitle'),
            ),
            h(
              'div',
              {
                key: 'hint',
                style: {
                  marginTop: 2,
                  fontSize: 12,
                  lineHeight: '18px',
                  color: 'var(--dsw-alias-label-secondary)',
                },
              },
              t('settingsHint'),
            ),
          ]),
          h(
            'div',
            {
              key: 'controls',
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                flex: 'none',
              },
            },
            [
              h(
                'button',
                {
                  key: 'preview',
                  type: 'button',
                  onClick: () => setPreviewing(true),
                  style: {
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--dsw-alias-border-l2)',
                    background: 'transparent',
                    color: 'var(--dsw-alias-label-primary)',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontFamily: 'inherit',
                  },
                },
                t('preview'),
              ),
              h(
                'button',
                {
                  key: 'switch',
                  type: 'button',
                  role: 'switch',
                  'aria-checked': enabled,
                  'aria-label': t('settingsTitle'),
                  onClick: toggle,
                  style: {
                    position: 'relative',
                    width: 36,
                    height: 20,
                    padding: 0,
                    borderRadius: 999,
                    border: 'none',
                    cursor: 'pointer',
                    background: enabled
                      ? 'var(--dsw-alias-brand-primary)'
                      : 'var(--dsw-alias-border-l2)',
                    transition: 'background 150ms ease',
                  },
                },
                h('span', {
                  key: 'knob',
                  style: {
                    position: 'absolute',
                    top: 2,
                    left: enabled ? 18 : 2,
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    background: '#fff',
                    transition: 'left 150ms ease',
                  },
                }),
              ),
            ],
          ),
          previewing
            ? h(Overlay, {
                key: 'preview',
                t,
                preview: true,
                onDone: () => setPreviewing(false),
              })
            : null,
        ],
      )
    }

    function BootAnimation({ t }) {
      const [phase, setPhase] = useState('deciding')
      const launchIdRef = useRef('')
      const handleDone = useCallback(() => setPhase('done'), [])

      useEffect(() => {
        let cancelled = false
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          setPhase('done')
          return undefined
        }
        readLaunchId()
          .then((launchId) => {
            if (cancelled) return
            if (readSeenLaunchId() === launchId) {
              setPhase('done')
              return
            }
            launchIdRef.current = launchId
            setPhase('playing')
          })
          .catch((error) => {
            console.warn('[boot-animation] skipped:', error)
            if (!cancelled) setPhase('done')
          })
        return () => {
          cancelled = true
        }
      }, [])

      if (phase !== 'playing' || launchIdRef.current === '') return null
      return h(Overlay, { launchId: launchIdRef.current, t, onDone: handleDone })
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          ctx.locale.register('boot-animation', 'en', {
            label: 'Boot animation',
            skip: 'Skip (Esc)',
            soundOn: 'Enable sound',
            soundOff: 'Mute',
            settingsTitle: 'Boot animation sound',
            settingsHint:
              'Muted by default on every launch. Turn this on to play sound at startup; the speaker button in the animation can still mute or unmute.',
            preview: 'Preview',
            previewBadge: 'Preview',
          })
        }, 'boot-animation: locale en')
        ctx.effect(() => {
          ctx.locale.register('boot-animation', 'zh', {
            label: '开启动画',
            skip: '跳过 (Esc)',
            soundOn: '开启声音',
            soundOff: '静音',
            settingsTitle: '开启动画声音',
            settingsHint: '每次启动默认静音。开启后启动时自动播放声音；动画中的喇叭按钮可随时切换。',
            preview: '预览效果',
            previewBadge: '预览',
          })
        }, 'boot-animation: locale zh')
        const t = ctx.locale.bind('boot-animation')
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            {
              name: 'shell.overlay',
              id: 'boot-animation',
              order: 100,
              label: 'Boot animation',
            },
            () => h(BootAnimation, { t }),
          ),
        )
        ctx.slots.inject('settings.general.item', () =>
          ctx.slots.register(
            {
              name: 'settings.general.item',
              id: 'boot-animation-sound',
              order: 25,
            },
            () => h(SettingsItem, { t }),
          ),
        )
      },
    }
  },
})
