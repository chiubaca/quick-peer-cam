import { useEffect, useMemo, useState } from 'react'

const STORAGE_KEY = 'qpc-camera-settings-v1'

interface CameraSettingsProps {
  stream: MediaStream
  fillLight: boolean
  onFillLightChange: (enabled: boolean) => void
  onStatus?: (message: string) => void
}

type NumericKey =
  | 'brightness'
  | 'contrast'
  | 'saturation'
  | 'exposureCompensation'
  | 'exposureTime'
  | 'colorTemperature'
  | 'iso'

type ModeKey = 'exposureMode' | 'whiteBalanceMode'

type NumericCapability = { min: number; max: number; step: number }
type ModeCapability = string[]

interface StoredSettings {
  numeric: Partial<Record<NumericKey, number>>
  modes: Partial<Record<ModeKey, string>>
  torch: boolean
  fillLight: boolean
}

const numericLabels: Record<NumericKey, string> = {
  brightness: 'Brightness',
  contrast: 'Contrast',
  saturation: 'Saturation',
  exposureCompensation: 'Exposure compensation',
  exposureTime: 'Exposure time',
  colorTemperature: 'Color temperature',
  iso: 'ISO',
}

const modeLabels: Record<ModeKey, string> = {
  exposureMode: 'Exposure mode',
  whiteBalanceMode: 'White balance',
}

function getVideoTrack(stream: MediaStream): MediaStreamTrack | undefined {
  return stream.getVideoTracks()[0]
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function snapToStep(value: number, min: number, step: number): number {
  if (!step || step <= 0) return value
  const steps = Math.round((value - min) / step)
  return min + steps * step
}

function loadStoredSettings(): StoredSettings | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as StoredSettings
  } catch {
    return null
  }
}

function saveStoredSettings(settings: StoredSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // ignore storage errors
  }
}

export function CameraSettings({
  stream,
  fillLight,
  onFillLightChange,
  onStatus,
}: CameraSettingsProps) {
  const [open, setOpen] = useState(false)
  const [numeric, setNumeric] = useState<Partial<Record<NumericKey, number>>>({})
  const [modes, setModes] = useState<Partial<Record<ModeKey, string>>>({})
  const [torch, setTorch] = useState(false)

  const track = useMemo(() => getVideoTrack(stream), [stream])
  const capabilities = useMemo(() => track?.getCapabilities(), [track])

  const numericCaps = useMemo(() => {
    const caps: Partial<Record<NumericKey, NumericCapability>> = {}
    if (!capabilities) return caps
    const keys: NumericKey[] = [
      'brightness',
      'contrast',
      'saturation',
      'exposureCompensation',
      'exposureTime',
      'colorTemperature',
      'iso',
    ]
    for (const key of keys) {
      const cap = capabilities[key as keyof MediaTrackCapabilities]
      if (cap && typeof cap === 'object' && 'min' in cap && 'max' in cap) {
        caps[key] = cap as NumericCapability
      }
    }
    return caps
  }, [capabilities])

  const modeCaps = useMemo(() => {
    const caps: Partial<Record<ModeKey, ModeCapability>> = {}
    if (!capabilities) return caps
    const keys: ModeKey[] = ['exposureMode', 'whiteBalanceMode']
    for (const key of keys) {
      const cap = capabilities[key as keyof MediaTrackCapabilities]
      if (Array.isArray(cap)) {
        caps[key] = cap as ModeCapability
      }
    }
    return caps
  }, [capabilities])

  const hasTorch = (capabilities as Record<string, unknown> | undefined)?.torch === true

  const hasAnyControl = useMemo(() => {
    return (
      hasTorch ||
      Object.keys(numericCaps).length > 0 ||
      Object.keys(modeCaps).length > 0
    )
  }, [hasTorch, numericCaps, modeCaps])

  useEffect(() => {
    const stored = loadStoredSettings()
    if (!stored) return

    const initialNumeric: Partial<Record<NumericKey, number>> = {}
    for (const [key, value] of Object.entries(stored.numeric)) {
      const k = key as NumericKey
      const cap = numericCaps[k]
      if (cap && typeof value === 'number') {
        initialNumeric[k] = clamp(value, cap.min, cap.max)
      }
    }

    const initialModes: Partial<Record<ModeKey, string>> = {}
    for (const [key, value] of Object.entries(stored.modes)) {
      const k = key as ModeKey
      const cap = modeCaps[k]
      if (cap && cap.includes(value)) {
        initialModes[k] = value
      }
    }

    setNumeric(initialNumeric)
    setModes(initialModes)
    setTorch(hasTorch && stored.torch)
    onFillLightChange(stored.fillLight)
  }, [numericCaps, modeCaps, hasTorch, onFillLightChange])

  useEffect(() => {
    saveStoredSettings({ numeric, modes, torch, fillLight })
  }, [numeric, modes, torch, fillLight])

  useEffect(() => {
    if (!track) return

    const constraints: MediaTrackConstraintSet = {}
    for (const [key, value] of Object.entries(numeric)) {
      if (typeof value === 'number') {
        ;(constraints as Record<string, number>)[key] = value
      }
    }
    for (const [key, value] of Object.entries(modes)) {
      if (value) {
        ;(constraints as Record<string, string>)[key] = value
      }
    }
    if (hasTorch) {
      ;(constraints as Record<string, unknown>).torch = torch
    }

    if (Object.keys(constraints).length === 0) return

    track
      .applyConstraints({ advanced: [constraints] })
      .then(() => {
        onStatus?.('Camera settings applied')
      })
      .catch((err: Error) => {
        onStatus?.(`Camera setting not applied: ${err.message}`)
      })
  }, [numeric, modes, torch, hasTorch, track, onStatus])

  const handleNumericChange = (key: NumericKey, value: number) => {
    const cap = numericCaps[key]
    if (!cap) return
    const clamped = clamp(value, cap.min, cap.max)
    const stepped = snapToStep(clamped, cap.min, cap.step)
    setNumeric((prev) => ({ ...prev, [key]: stepped }))
  }

  const handleModeChange = (key: ModeKey, value: string) => {
    setModes((prev) => ({ ...prev, [key]: value }))
  }

  const handleReset = async () => {
    const resetNumeric: Partial<Record<NumericKey, number>> = {}
    for (const [key, cap] of Object.entries(numericCaps)) {
      const k = key as NumericKey
      resetNumeric[k] = cap.min + (cap.max - cap.min) / 2
    }

    const resetModes: Partial<Record<ModeKey, string>> = {}
    for (const [key, cap] of Object.entries(modeCaps)) {
      const k = key as ModeKey
      resetModes[k] = cap[0] ?? 'continuous'
    }

    setNumeric(resetNumeric)
    setModes(resetModes)
    setTorch(false)
    onFillLightChange(false)

    if (track) {
      try {
        await track.applyConstraints({ advanced: [{}] })
        onStatus?.('Camera settings reset')
      } catch (err) {
        onStatus?.(`Could not reset camera: ${(err as Error).message}`)
      }
    }
  }

  const handleLowLightBoost = () => {
    const boostNumeric: Partial<Record<NumericKey, number>> = {}

    const exposureComp = numericCaps.exposureCompensation
    if (exposureComp) {
      boostNumeric.exposureCompensation = clamp(
        exposureComp.max,
        exposureComp.min,
        exposureComp.max,
      )
    }

    const brightness = numericCaps.brightness
    if (brightness) {
      boostNumeric.brightness = clamp(
        brightness.max * 0.85,
        brightness.min,
        brightness.max,
      )
    }

    const contrast = numericCaps.contrast
    if (contrast) {
      boostNumeric.contrast = clamp(
        contrast.min + (contrast.max - contrast.min) * 0.55,
        contrast.min,
        contrast.max,
      )
    }

    const saturation = numericCaps.saturation
    if (saturation) {
      boostNumeric.saturation = clamp(
        saturation.min + (saturation.max - saturation.min) * 0.6,
        saturation.min,
        saturation.max,
      )
    }

    const iso = numericCaps.iso
    if (iso) {
      boostNumeric.iso = clamp(iso.max * 0.8, iso.min, iso.max)
    }

    const boostModes: Partial<Record<ModeKey, string>> = {}
    if (modeCaps.exposureMode?.includes('continuous')) {
      boostModes.exposureMode = 'continuous'
    } else if (modeCaps.exposureMode?.includes('manual')) {
      boostModes.exposureMode = 'manual'
    }
    if (modeCaps.whiteBalanceMode?.includes('auto')) {
      boostModes.whiteBalanceMode = 'auto'
    } else if (modeCaps.whiteBalanceMode?.includes('continuous')) {
      boostModes.whiteBalanceMode = 'continuous'
    }

    setNumeric((prev) => ({ ...prev, ...boostNumeric }))
    setModes((prev) => ({ ...prev, ...boostModes }))

    if (hasTorch) {
      setTorch(true)
    } else {
      onFillLightChange(true)
    }

    onStatus?.('Low-light boost applied')
  }

  const lightActive = hasTorch ? torch : fillLight
  const lightLabel = hasTorch ? 'Torch' : 'Fill light'

  return (
    <>
      <button
        className="camera-settings-toggle action-btn"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Camera settings"
        aria-expanded={open}
      >
        ⚙ Camera
      </button>

      {open && (
        <div className="camera-settings-panel">
          <div className="camera-settings-header">
            <h2>Camera settings</h2>
            <button
              className="camera-settings-close"
              onClick={() => setOpen(false)}
              aria-label="Close camera settings"
            >
              ✕
            </button>
          </div>

          {!hasAnyControl && (
            <p className="camera-settings-empty">
              Your camera does not expose manual controls.
            </p>
          )}

          {hasTorch || (
            <label className="camera-setting fill-light-toggle">
              <span>{lightLabel}</span>
              <button
                className={`toggle ${lightActive ? 'active' : ''}`}
                onClick={() => onFillLightChange(!fillLight)}
                aria-pressed={lightActive}
              >
                {lightActive ? 'On' : 'Off'}
              </button>
            </label>
          )}

          {hasTorch && (
            <label className="camera-setting">
              <span>Torch</span>
              <button
                className={`toggle ${torch ? 'active' : ''}`}
                onClick={() => setTorch((prev) => !prev)}
                aria-pressed={torch}
              >
                {torch ? 'On' : 'Off'}
              </button>
            </label>
          )}

          {(Object.keys(modeCaps) as ModeKey[]).map((key) => {
            const cap = modeCaps[key]
            if (!cap) return null
            const value = modes[key] != null ? modes[key] : cap[0]
            return (
              <label key={key} className="camera-setting">
                <span>{modeLabels[key]}</span>
                <select
                  value={value}
                  onChange={(e) => handleModeChange(key, e.target.value)}
                >
                  {cap.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
              </label>
            )
          })}

          {(Object.keys(numericCaps) as NumericKey[]).map((key) => {
            const cap = numericCaps[key]
            if (!cap) return null
            const fallback = cap.min + (cap.max - cap.min) / 2
            const value = numeric[key] != null ? numeric[key]! : fallback
            return (
              <label key={key} className="camera-setting">
                <span>{numericLabels[key]}</span>
                <input
                  type="range"
                  min={cap.min}
                  max={cap.max}
                  step={cap.step || 'any'}
                  value={value}
                  onChange={(e) =>
                    handleNumericChange(key, parseFloat(e.target.value))
                  }
                />
                <output>{value.toFixed(2)}</output>
              </label>
            )
          })}

          <div className="camera-settings-actions">
            <button className="preset-btn" onClick={handleLowLightBoost}>
              Low-light boost
            </button>
            <button className="reset-btn" onClick={handleReset}>
              Reset
            </button>
          </div>
        </div>
      )}
    </>
  )
}
