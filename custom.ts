/**
 * BMP390 MakeCode extension (micro:bit)
 * - I2C address default 0x77 (some boards use 0x76)
 * - Blocks:
 *   - Alusta BMP390
 *   - Lue BMP390
 *   - ilmanpaine (hPa)  → 1 desimaali
 *   - lämpötila (°C)   → 1 desimaali
 */

namespace bmp390 {
    let _addr = 0x77
    let _inited = false

    let _tLin = 0
    let _temperatureC = 0
    let _pressurePa = 0

    // Calibration parameters
    let _PAR_T1 = 0
    let _PAR_T2 = 0
    let _PAR_T3 = 0

    let _PAR_P1 = 0
    let _PAR_P2 = 0
    let _PAR_P3 = 0
    let _PAR_P4 = 0
    let _PAR_P5 = 0
    let _PAR_P6 = 0
    let _PAR_P7 = 0
    let _PAR_P8 = 0
    let _PAR_P9 = 0
    let _PAR_P10 = 0
    let _PAR_P11 = 0

    // Registers
    const REG_CHIP_ID = 0x00
    const REG_STATUS = 0x03
    const REG_DATA = 0x04
    const REG_PWR_CTRL = 0x1B
    const REG_OSR = 0x1C
    const REG_CONFIG = 0x1F
    const REG_CMD = 0x7E
    const REG_CALIB = 0x31

    const CHIP_ID_EXPECTED = 0x60
    const CMD_SOFTRESET = 0xB6

    function writeReg(reg: number, value: number): void {
        const b = pins.createBuffer(2)
        b[0] = reg & 0xFF
        b[1] = value & 0xFF
        pins.i2cWriteBuffer(_addr, b, false)
    }

    function readReg(reg: number): number {
        pins.i2cWriteNumber(_addr, reg, NumberFormat.UInt8BE, true)
        return pins.i2cReadNumber(_addr, NumberFormat.UInt8BE, false)
    }

    function readBuf(reg: number, len: number): Buffer {
        pins.i2cWriteNumber(_addr, reg, NumberFormat.UInt8BE, true)
        return pins.i2cReadBuffer(_addr, len, false)
    }

    function pow2(n: number): number {
        return Math.pow(2, n)
    }

    function round1(value: number): number {
        return Math.round(value * 10) / 10
    }

    function readCalibration(): void {
        const raw = readBuf(REG_CALIB, 21)

        const T1 = raw.getNumber(NumberFormat.UInt16LE, 0)
        const T2 = raw.getNumber(NumberFormat.UInt16LE, 2)
        const T3 = raw.getNumber(NumberFormat.Int8LE, 4)

        const P1 = raw.getNumber(NumberFormat.Int16LE, 5)
        const P2 = raw.getNumber(NumberFormat.Int16LE, 7)
        const P3 = raw.getNumber(NumberFormat.Int8LE, 9)
        const P4 = raw.getNumber(NumberFormat.Int8LE, 10)

        const P5 = raw.getNumber(NumberFormat.UInt16LE, 11)
        const P6 = raw.getNumber(NumberFormat.UInt16LE, 13)
        const P7 = raw.getNumber(NumberFormat.Int8LE, 15)
        const P8 = raw.getNumber(NumberFormat.Int8LE, 16)

        const P9 = raw.getNumber(NumberFormat.Int16LE, 17)
        const P10 = raw.getNumber(NumberFormat.Int8LE, 19)
        const P11 = raw.getNumber(NumberFormat.Int8LE, 20)

        _PAR_T1 = T1 / pow2(-8)
        _PAR_T2 = T2 / pow2(30)
        _PAR_T3 = T3 / pow2(48)

        _PAR_P1 = (P1 - pow2(14)) / pow2(20)
        _PAR_P2 = (P2 - pow2(14)) / pow2(29)
        _PAR_P3 = P3 / pow2(32)
        _PAR_P4 = P4 / pow2(37)
        _PAR_P5 = P5 / pow2(-3)
        _PAR_P6 = P6 / pow2(6)
        _PAR_P7 = P7 / pow2(8)
        _PAR_P8 = P8 / pow2(15)
        _PAR_P9 = P9 / pow2(48)
        _PAR_P10 = P10 / pow2(48)
        _PAR_P11 = P11 / pow2(65)
    }

    function compensateTemperature(uncompTemp: number): number {
        const partial1 = uncompTemp - _PAR_T1
        const partial2 = partial1 * _PAR_T2
        _tLin = partial2 + (partial1 * partial1) * _PAR_T3
        return _tLin
    }

    function compensatePressure(uncompPress: number): number {
        const T = _tLin
        const T2 = T * T
        const T3 = T2 * T

        let partial1 = _PAR_P6 * T
        let partial2 = _PAR_P7 * T2
        let partial3 = _PAR_P8 * T3
        const out1 = _PAR_P5 + partial1 + partial2 + partial3

        partial1 = _PAR_P2 * T
        partial2 = _PAR_P3 * T2
        partial3 = _PAR_P4 * T3
        const out2 = uncompPress * (_PAR_P1 + partial1 + partial2 + partial3)

        const press2 = uncompPress * uncompPress
        const part4 = press2 * (_PAR_P9 + _PAR_P10 * T) + (uncompPress * press2) * _PAR_P11

        return out1 + out2 + part4
    }

    //% block="Alusta BMP390"
    //% group="BMP390"
    export function initBMP390(): void {
        let chip = readReg(REG_CHIP_ID)
        if (chip != CHIP_ID_EXPECTED) {
            _addr = 0x76
            chip = readReg(REG_CHIP_ID)
        }

        if (chip != CHIP_ID_EXPECTED) {
            _inited = false
            return
        }

        writeReg(REG_CMD, CMD_SOFTRESET)
        basic.pause(10)

        readCalibration()

        const osr_t = 0b001
        const osr_p = 0b101
        writeReg(REG_OSR, (osr_t << 3) | osr_p)

        const iirCoeff = 0b010
        writeReg(REG_CONFIG, (iirCoeff << 1))

        writeReg(REG_PWR_CTRL, 0x33)

        _inited = true
    }

    //% block="Lue BMP390"
    //% group="BMP390"
    export function readBMP390(): void {
        if (!_inited) initBMP390()
        if (!_inited) return

        writeReg(REG_PWR_CTRL, 0x13)

        const readyMask = 0x60
        let tries = 0
        while (((readReg(REG_STATUS) & readyMask) != readyMask) && tries < 50) {
            basic.pause(2)
            tries++
        }

        const d = readBuf(REG_DATA, 6)
        const uncompPress = (d[2] << 16) | (d[1] << 8) | d[0]
        const uncompTemp = (d[5] << 16) | (d[4] << 8) | d[3]

        _temperatureC = compensateTemperature(uncompTemp)
        _pressurePa = compensatePressure(uncompPress)
    }

    //% block="ilmanpaine"
    //% group="BMP390"
    export function pressure(): number {
        return round1(_pressurePa / 100.0)
    }

    //% block="lämpötila"
    //% group="BMP390"
    export function temperature(): number {
        return round1(_temperatureC)
    }

    // Hidden helper (optional)
    //% blockHidden=true
    export function _setAddress(addr7bit: number): void {
        _addr = addr7bit & 0x7F
        _inited = false
    }
}