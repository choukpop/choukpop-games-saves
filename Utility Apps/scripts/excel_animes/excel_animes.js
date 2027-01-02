'use strict'
const fs = require('fs')
const path = require('path')
const os = require('os')
const util = require('util')
const readline = require('readline')
const { spawnSync, spawn } = require('child_process')

// ============================================
// CONFIG
// ============================================
const CONFIG = {
    EXCEL_PATH: path.join(__dirname, 'animes_rework.xlsx'),
    BACKUP_FOLDER: path.join(__dirname, 'excel_backups'),
    TEST_FOLDER: path.join(__dirname, 'excel_test'),
    // Main Title, Alternative Title, Season (e Link nas folhas de LINK_SHEETS)
    SHEETS: ['Ecchi', 'Powers', 'Note 10', 'Note 9', 'Note 8', 'Hentai', 'Doramas'],
    LINK_SHEETS: ['Hentai', 'Doramas']
}

// needsReload: houve uma tentativa de gravar, a cache do menu já não serve
const appState = { isTestEnvironment: false, needsReload: false }
const getExcelPath = () => appState.isTestEnvironment
    ? path.join(CONFIG.TEST_FOLDER, path.basename(CONFIG.EXCEL_PATH))
    : CONFIG.EXCEL_PATH

// ============================================
// CONSTANTES
// ============================================
const KEYS_UP = ['\x1b[A', '\x1bOA']
const KEYS_DOWN = ['\x1b[B', '\x1bOB']
const KEYS_FIRST = ['\x1b[H', '\x1bOH', '\x1b[1~']
const KEYS_LAST = ['\x1b[F', '\x1bOF', '\x1b[4~']
const KEYS_LEFT = ['\x1b[D', '\x1bOD']
const KEYS_RIGHT = ['\x1b[C', '\x1bOC']
const KEYS_ENTER = ['\r', '\n']
const KEYS_BACK = ['\x1b', '\x7f', '\b']
const KEY_PATTERN = /\x1b\[[0-9;]*[A-Za-z~]|\x1bO[A-Za-z]|[\s\S]/g
const SCREEN_ROWS_RESERVED = 14
const HIDE_CURSOR = '\x1b[?25l'
const SHOW_CURSOR = '\x1b[?25h'

// ============================================
// CHANGE COLORS
// ============================================
const colorize = (hex, text) => process.stdout.isTTY ? util.styleText(hex, text) : text
const boldColorText = text => colorize('#ffffff', text)
const greenText = text => colorize('#4caf50', text)
const redText = text => colorize('#f44336', text)
const dimText = text => colorize('#888888', text)
const cyanText = text => colorize('#00bcd4', text)
const yellowText = text => colorize('#ffeb3b', text)
const purpleText = text => colorize('#9c27b0', text)

// ============================================
// SCREEN
// ============================================
const screen = (() => {
    let hasContent = false
    const isBlank = line => util.stripVTControlCharacters(line).trim() === ''
    const toLines = parts => {
        const lines = parts.flat(Infinity)
            .filter(part => part !== null && part !== undefined && part !== false)
            .flatMap(part => String(part).split('\n'))
        while (lines.length && isBlank(lines[0])) lines.shift()
        while (lines.length && isBlank(lines[lines.length - 1])) lines.pop()
        return lines
    }
    const draw = (parts, { attached = false, lineEnd = '\n' } = {}) => {
        const lines = toLines(parts)
        if (lines.length === 0) return
        const gap = hasContent && !attached ? '\n' : ''
        process.stdout.write(gap + lines.join('\n') + lineEnd)
        hasContent = true
    }
    return {
        clear() { console.clear(); hasContent = false },
        block: (...parts) => draw(parts),
        add: (...parts) => draw(parts, { attached: true }),
        prompt: (parts, attached = false) => draw(parts, { attached, lineEnd: ' ' }),
        answer: text => process.stdout.write(text + '\n'),
        end: () => process.stdout.write('\n')
    }
})()

// ============================================
// HELPERS DE UI / INPUT
// ============================================
function printMainTitle(subtitle) {
    screen.block(
        dimText('==========================================='),
        purpleText('              ANIME MANAGER'),
        dimText('===========================================')
    )
    if (appState.isTestEnvironment) {
        screen.block(
            yellowText('[TEST ENVIRONMENT] The official file is not touched. Working on:'),
            dimText(`    ${getExcelPath()}`)
        )
    }
    if (subtitle) screen.block(purpleText(subtitle))
}

function readKeys(handler) {
    return new Promise(resolve => {
        const onData = receivedText => {
            for (const keyText of receivedText.match(KEY_PATTERN)) {
                if (keyText === '\x03') { screen.end(); process.exit(130) }
                const result = handler(keyText)
                if (result === undefined) continue
                process.stdin.removeListener('data', onData)
                process.stdin.setRawMode(false)
                process.stdin.pause()
                resolve(result)
                return
            }
        }
        process.stdin.setRawMode(true)
        process.stdin.setEncoding('utf8')
        process.stdin.resume()
        process.stdin.on('data', onData)
    })
}

function waitOrBack(questionText = '') {
    screen.prompt([dimText('Enter = continue | Esc = back'), questionText])
    return readKeys(keyText => {
        if (KEYS_BACK.includes(keyText)) {
            screen.answer(dimText('back'))
            return false
        }
        if (KEYS_ENTER.includes(keyText)) {
            screen.answer('')
            return true
        }
    })
}

async function askYesNoKey(questionText, defaultAnswer = 'y') {
    const hint = defaultAnswer === 'y' ? '[Y/n]' : '[y/N]'
    screen.prompt([dimText('y/n = answer | Enter = default | Esc = back'), `${questionText} ${dimText(hint)}`])
    return readKeys(keyText => {
        if (KEYS_BACK.includes(keyText)) {
            screen.answer(dimText('back'))
            return null
        }
        const key = keyText.toLowerCase()
        if (!KEYS_ENTER.includes(keyText) && key !== 'y' && key !== 'n') return
        const answer = KEYS_ENTER.includes(keyText) ? defaultAnswer : key
        screen.answer(answer === 'y' ? greenText('y') : redText('n'))
        return answer === 'y'
    })
}

// Devolve o texto escrito, ou null com Esc
function askText(questionText, { currentValue = '', allowEmpty = false } = {}) {
    let typedText = currentValue
    screen.prompt([dimText('Enter = confirm | Esc = back'), `${yellowText(questionText)}`])
    process.stdout.write(typedText)
    return readKeys(keyText => {
        if (keyText === '\x1b') {
            screen.answer(dimText(' back'))
            return null
        }
        if (KEYS_ENTER.includes(keyText)) {
            if (!allowEmpty && typedText.trim() === '') return
            screen.answer('')
            return typedText.trim()
        }
        if (keyText === '\x7f' || keyText === '\b') {
            // Sem texto para apagar, o Backspace volta para trás como nos menus
            if (typedText === '') {
                screen.answer(dimText(' back'))
                return null
            }
            typedText = Array.from(typedText).slice(0, -1).join('')
            readline.moveCursor(process.stdout, -1, 0)
            readline.clearScreenDown(process.stdout)
            return
        }
        if (keyText.startsWith('\x1b') || keyText < ' ') return
        typedText += keyText
        process.stdout.write(keyText)
    })
}

async function askChoiceWithArrows({ drawScreen, heading, options, renderOption, hintText, initialIndex = 0, pageSize = 0 }) {
    let selectedIndex = Math.max(0, initialIndex)
    let firstVisibleIndex = 0
    let showDetails = false
    const hasDetails = options.some(option => option.details)
    const drawEverything = () => {
        const maxVisibleOptions = Math.max(5, (process.stdout.rows || 30) - SCREEN_ROWS_RESERVED)
        if (selectedIndex < firstVisibleIndex) firstVisibleIndex = selectedIndex
        if (selectedIndex >= firstVisibleIndex + maxVisibleOptions) firstVisibleIndex = selectedIndex - maxVisibleOptions + 1
        let endVisibleIndex = Math.min(options.length, firstVisibleIndex + maxVisibleOptions)
        const page = pageSize ? Math.floor(selectedIndex / pageSize) : 0
        const totalPages = pageSize ? Math.ceil(options.length / pageSize) : 1
        if (pageSize) {
            firstVisibleIndex = page * pageSize
            endVisibleIndex = Math.min(options.length, firstVisibleIndex + pageSize)
        }
        drawScreen()
        screen.block(
            heading,
            !pageSize && firstVisibleIndex > 0 && dimText(`  ... ${firstVisibleIndex} more above`),
            options.slice(firstVisibleIndex, endVisibleIndex).map((option, offset) => [
                renderOption(option, firstVisibleIndex + offset === selectedIndex),
                // Com os detalhes ligados, as temporadas aparecem por baixo
                showDetails && option.details && option.details.length > 1
                && option.details.map(detail => dimText(`      -> ${detail}`))
            ]),
            !pageSize && endVisibleIndex < options.length && dimText(`  ... ${options.length - endVisibleIndex} more below`)
        )
        if (pageSize) screen.block(cyanText(`Page ${page + 1}/${totalPages}`))
        screen.block(hintText || dimText(`Up/Down = move | ${pageSize ? 'Left/Right = page | ' : ''}${hasDetails ? 'D = details | ' : ''}Enter = select | Esc = back`))
    }
    process.stdout.write(HIDE_CURSOR)
    drawEverything()
    const chosen = await readKeys(keyText => {
        if (KEYS_ENTER.includes(keyText)) return options[selectedIndex]
        if (KEYS_BACK.includes(keyText)) return null
        if (KEYS_UP.includes(keyText)) selectedIndex = (selectedIndex - 1 + options.length) % options.length
        else if (KEYS_DOWN.includes(keyText)) selectedIndex = (selectedIndex + 1) % options.length
        else if (KEYS_FIRST.includes(keyText)) selectedIndex = 0
        else if (KEYS_LAST.includes(keyText)) selectedIndex = options.length - 1
        else if (pageSize && (KEYS_LEFT.includes(keyText) || KEYS_RIGHT.includes(keyText))) {
            const totalPages = Math.ceil(options.length / pageSize)
            const step = KEYS_LEFT.includes(keyText) ? -1 : 1
            const page = (Math.floor(selectedIndex / pageSize) + step + totalPages) % totalPages
            selectedIndex = page * pageSize
        }
        else if (hasDetails && keyText.toLowerCase() === 'd') showDetails = !showDetails
        else return
        // As linhas vazias do menu não se podem escolher
        const direction = KEYS_UP.includes(keyText) ? -1 : 1
        while (options[selectedIndex].spacer) selectedIndex = (selectedIndex + direction + options.length) % options.length
        drawEverything()
    })
    process.stdout.write(SHOW_CURSOR)
    return chosen
}

const renderLabel = (option, isSelected) => isSelected ? greenText(`> ${option.label}`) : `  ${option.label}`

// Lista dividida em páginas
function askFromList(settings) {
    const PAGE_SIZE = 20 // animes por página: muda aqui
    return askChoiceWithArrows({ ...settings, pageSize: PAGE_SIZE })
}

// ============================================
// EXCEL (PowerShell + Excel instalado)
// ============================================
// Cada folha: Total em B2, cabeçalho na linha 2 a partir de D (F ou G) e uma linha por temporada
const POWERSHELL_PATH = path.join(__dirname, 'excel.ps1')

function runExcel(request) {
    return new Promise((resolve, reject) => {
        const hasProgress = ['read', 'readMany'].includes(request.action)
        const lineText = i => dimText(`[${i}] Reading Excel...`)
        // \n cria a linha de separação; o \r inicial garante que estamos no início
        if (hasProgress) process.stdout.write(`\n${lineText('0/???')}`)

        const tempFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'excel_animes_'))
        const cleanup = () => fs.rmSync(tempFolder, { recursive: true, force: true })
        try {
            const requestPath = path.join(tempFolder, 'request.json')
            const responsePath = path.join(tempFolder, 'response.json')
            fs.writeFileSync(requestPath, JSON.stringify({ ...request, file: getExcelPath() }), 'utf8')

            const child = spawn('powershell.exe', [
                '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', POWERSHELL_PATH, requestPath, responsePath
            ], { windowsHide: true })

            let errText = ''
            const onProgress = chunk => {
                const text = chunk.toString('utf8')
                errText += text
                const match = text.match(/\r\[(\d+)\/(\d+)\]/)
                if (!match) return
                process.stdout.write(`\r${lineText(`${match[1]}/${match[2]}`)}`)
            }
            child.stderr.on('data', onProgress)

            child.on('error', err => { cleanup(); reject(err) })
            child.on('close', code => {
                try {
                    if (hasProgress) process.stdout.write('\r' + ' '.repeat(60) + '\r')
                    if (code !== 0) {
                        const clean = errText.replace(/\r\[[^\]]+\]/g, '').trim()
                        throw new Error(clean || 'PowerShell failed')
                    }
                    resolve(JSON.parse(fs.readFileSync(responsePath, 'utf8')))
                } catch (err) {
                    reject(err)
                } finally {
                    cleanup()
                }
            })
        } catch (err) {
            cleanup()
            reject(err)
        }
    })
}

function backupExcel() {
    const twoDigits = number => String(number).padStart(2, '0')
    const now = new Date()
    const date = `${twoDigits(now.getDate())}_${twoDigits(now.getMonth() + 1)}_${now.getFullYear()}`
    const time = `${twoDigits(now.getHours())}h${twoDigits(now.getMinutes())}m${twoDigits(now.getSeconds())}`
    fs.mkdirSync(CONFIG.BACKUP_FOLDER, { recursive: true })
    const backupPath = path.join(CONFIG.BACKUP_FOLDER, `animes_rework_${date}_${time}.xlsx`)
    fs.copyFileSync(getExcelPath(), backupPath)
    return backupPath
}

// ============================================
// ANIMES
// ============================================
const animeName = anime => anime.main || anime.alt || '(no name)'
const itemName = sheetName => sheetName === 'Doramas' ? 'dorama' : 'anime'
const titleHelp = sheetName => sheetName === 'Doramas'
    ? { main: 'Nome em inglês', alt: 'Nome em português', link: 'Link no MyDramaList' }
    : { main: 'Nome em japonês', alt: 'Nome em inglês', link: 'Link no MyAnimeList' }

// Linhas seguidas com o mesmo nome são o mesmo anime
function groupAnimes(rows) {
    const animes = []
    for (const row of rows) {
        const previous = animes[animes.length - 1]
        const isSame = previous
            && previous.main.toLowerCase() === row.main.toLowerCase()
            && previous.alt.toLowerCase() === row.alt.toLowerCase()
        const season = { name: row.season, link: row.link }
        if (isSame) previous.seasons.push(season)
        else animes.push({ main: row.main, alt: row.alt, seasons: [season] })
    }
    return animes
}

// O total conta pelo Main Title, por isso nunca fica vazio
const flattenAnimes = animes => animes.flatMap(anime =>
    anime.seasons.map(season => ({ main: anime.main || anime.alt, alt: anime.alt, season: season.name, link: season.link })))

async function confirmAndSave(sheetName, expectedRows, animes, previewLines) {
    screen.block(yellowText(`[PREVIEW - ${sheetName}]`))
    screen.block(previewLines)
    if (!await askYesNoKey(yellowText('Save these changes?'), 'n')) return false
    appState.needsReload = true
    try {
        if (!appState.isTestEnvironment) screen.block(dimText(`Backup: ${backupExcel()}`))
        screen.block(dimText('Saving...'))
        const response = await runExcel({ action: 'write', sheet: sheetName, expected: expectedRows, rows: flattenAnimes(animes) })
        screen.block(greenText(`[OK] Saved | ${response.total}`))
    } catch (err) {
        screen.block(redText(`[FAILED] ${err.message}`))
    }
    await waitOrBack()
    return true
}

// Pergunta com uma mini descrição por cima. Devolve null com Esc
function askWithHelp(label, help, currentValue = '') {
    screen.block(dimText(help))
    return askText(label, { currentValue, allowEmpty: true })
}

// Pede temporadas até ficar vazio; devolve null com Esc
async function askSeasons(startNumber) {
    const names = []
    while (true) {
        const name = await askText(`Season ${startNumber + names.length} name (empty = done):`, { allowEmpty: true })
        if (name === null) return null
        if (name === '') return names
        names.push(name)
    }
}

// Pede o link de cada temporada; devolve null com Esc
async function askLinks(sheetName, names) {
    const seasons = []
    for (const name of names) {
        if (!CONFIG.LINK_SHEETS.includes(sheetName)) {
            seasons.push({ name, link: '' })
            continue
        }
        const link = await askWithHelp(`Link for ${name} (empty = none):`, titleHelp(sheetName).link)
        if (link === null) return null
        seasons.push({ name, link })
    }
    return seasons
}

const seasonLines = seasons => seasons.map(season => greenText(`    + ${season.name}${season.link ? ` | ${season.link}` : ''}`))

async function addAnime(sheetName, rows) {
    const help = titleHelp(sheetName)
    screen.clear()
    printMainTitle(`ADD ${itemName(sheetName).toUpperCase()} - ${sheetName}`)
    let main = await askWithHelp('Main Title:', help.main)
    if (main === null) return
    const alt = await askWithHelp('Alternative Title (empty = none):', help.alt)
    if (alt === null) return
    main = main || alt
    if (!main) {
        screen.block(redText('Write at least one title.'))
        await waitOrBack()
        return
    }
    const animes = groupAnimes(rows)
    const alreadyExists = animes.some(anime => anime.main.toLowerCase() === main.toLowerCase())
    if (alreadyExists && !await askYesNoKey(redText('That title already exists in this sheet. Add anyway?'), 'n')) return
    let names = await askSeasons(1)
    if (names === null) return
    if (names.length <= 1) names = ['Season 1']
    const seasons = await askLinks(sheetName, names)
    if (seasons === null) return
    animes.push({ main, alt, seasons })
    await confirmAndSave(sheetName, rows, animes, [
        greenText(`+ ${main}`),
        alt && dimText(`  ${alt}`),
        seasonLines(seasons)
    ])
}

async function addSeasons(sheetName, rows, animes, anime) {
    const before = anime.seasons[0].name
    let firstSeason = before
    if (anime.seasons.length === 1 && /^season 1$/i.test(before)) {
        firstSeason = await askText('Name for the first season:', { currentValue: anime.main })
        if (firstSeason === null) return false
    }
    const names = await askSeasons(anime.seasons.length + 1)
    if (names === null || names.length === 0) return false
    const newSeasons = await askLinks(sheetName, names)
    if (newSeasons === null) return false
    const preview = [
        animeName(anime),
        firstSeason !== before && yellowText(`    ~ ${before} -> ${firstSeason}`),
        seasonLines(newSeasons)
    ]
    anime.seasons[0].name = firstSeason
    anime.seasons.push(...newSeasons)
    return confirmAndSave(sheetName, rows, animes, preview)
}

async function editAnime(sheetName, rows, animes, anime) {
    const help = titleHelp(sheetName)
    const changes = []
    const askValue = async (label, hint, before) => {
        const after = await askWithHelp(label, hint, before)
        if (after !== null && after !== before) changes.push(yellowText(`~ ${before || '(empty)'} -> ${after || '(empty)'}`))
        return after
    }
    const main = await askValue('Main Title:', help.main, anime.main)
    if (main === null) return false
    const alt = await askValue('Alternative Title:', help.alt, anime.alt)
    if (alt === null) return false
    const seasons = []
    for (const [index, season] of anime.seasons.entries()) {
        const name = await askValue(`Season ${index + 1}:`, 'Nome da temporada', season.name)
        if (name === null) return false
        const link = CONFIG.LINK_SHEETS.includes(sheetName)
            ? await askValue('Link:', help.link, season.link)
            : ''
        if (link === null) return false
        seasons.push({ name, link })
    }
    if (changes.length === 0) {
        screen.block(dimText('Nothing changed.'))
        await waitOrBack()
        return false
    }
    Object.assign(anime, { main, alt, seasons })
    return confirmAndSave(sheetName, rows, animes, changes)
}

async function deleteSeason(sheetName, rows, animes, anime) {
    const chosen = await askChoiceWithArrows({
        drawScreen: () => { screen.clear(); printMainTitle(animeName(anime)) },
        heading: yellowText('[DELETE SEASON]'),
        options: anime.seasons.map((season, index) => ({ label: season.name || '(empty)', index })),
        renderOption: renderLabel
    })
    if (!chosen) return false
    anime.seasons.splice(chosen.index, 1)
    return confirmAndSave(sheetName, rows, animes, [animeName(anime), redText(`    - ${chosen.label}`)])
}

async function deleteAnime(sheetName, rows, animes, anime) {
    const remaining = animes.filter(other => other !== anime)
    return confirmAndSave(sheetName, rows, remaining, [
        redText(`- ${animeName(anime)}`),
        anime.seasons.map(season => redText(`    - ${season.name}`))
    ])
}

// ============================================
// WATCHING + UPCOMING
// ============================================
const WEEK_DAYS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']
const UNKNOWN_DATE = '??/??/????'

// A ordem dos campos é a ordem das perguntas
const TABLES = {
    'Watching': [
        { name: 'Week Day', ask: 'weekDay', help: 'Dia da semana em que sai' },
        { name: 'Excel Sort', ask: 'yesNo', help: 'Já o puseste numa categoria (database)?' },
        { name: 'Bookmarks', ask: 'yesNo', help: 'Já está nos favoritos do browser?' },
        { name: 'Main Title', ask: 'name', help: 'Nome em japonês' },
        { name: 'Alternative Title', ask: 'name', help: 'Nome em inglês' },
        { name: 'Season', ask: 'season', type: 'number', help: 'Número da temporada' },
        { name: 'Watch Source', ask: 'text', help: 'Link onde vês' }
    ],
    'Upcoming': [
        { name: 'Date', ask: 'date', type: 'date', help: 'Quando estreia' },
        { name: 'Category', ask: 'category', help: 'Em que categoria entra' },
        { name: 'Main Title', ask: 'name', help: 'Nome em japonês' },
        { name: 'Alternative Title', ask: 'name', help: 'Nome em inglês' },
        { name: 'Season', ask: 'season', type: 'number', help: 'Número da temporada' },
        { name: 'Source', ask: 'text', help: 'Link da info (MyAnimeList)' },
        { name: 'Watch Source', ask: 'text', help: 'Link onde vês' }
    ]
}

const LABEL_WIDTH = Math.max(
    ...Object.values(TABLES).flat().map(field => field.name.length)
) + 2
const hasName = values => Boolean(values['Main Title'] || values['Alternative Title'])
const rowName = values => values['Main Title'] || values['Alternative Title'] || '(no name)'
const showValue = value => value || dimText('(empty)')
const summaryLine = (name, value) => `${cyanText(name.padEnd(LABEL_WIDTH))} : ${showValue(value)}`
const fullName = values => values['Main Title'] && values['Alternative Title']
    ? `${values['Main Title']} (${values['Alternative Title']})`
    : rowName(values)

function isValidDate(text) {
    if (/^\d{4}\??$/.test(text)) return true
    const parts = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (!parts) return false
    const [, day, month, year] = parts.map(Number)
    const date = new Date(year, month - 1, day)
    return date.getDate() === day && date.getMonth() === month - 1
}

// Todas as funções de pergunta devolvem null com Esc
async function askList(redraw, labels, current) {
    const chosen = await askChoiceWithArrows({
        drawScreen: redraw,
        options: labels.map(label => ({ label })),
        initialIndex: labels.indexOf(current),
        renderOption: renderLabel
    })
    return chosen ? chosen.label : null
}

async function askDate(redraw, current) {
    while (true) {
        const option = await askList(redraw, ['Write date', 'Unknown'], current === UNKNOWN_DATE ? 'Unknown' : 'Write date')
        if (option === null) return null
        if (option === 'Unknown') return UNKNOWN_DATE
        // Sem limpar a consola: o campo aparece por baixo das opções
        let typed = current === UNKNOWN_DATE ? '' : current
        while (true) {
            typed = await askText('Date (dd/mm/yyyy or year):', { currentValue: typed })
            if (typed === null) break
            if (isValidDate(typed)) return typed
            screen.block(redText('Invalid date.'))
        }
    }
}

// "07/01/2027" -> "quinta"
function weekDayFromDate(text) {
    const [day, month, year] = text.split('/').map(Number)
    // getDay() começa no domingo (0); WEEK_DAYS começa na segunda
    return WEEK_DAYS[(new Date(year, month - 1, day).getDay() + 6) % 7]
}

async function askWeekDay(redraw, current) {
    while (true) {
        const option = await askList(redraw, ['Write date', ...WEEK_DAYS], current || 'Write date')
        if (option !== 'Write date') return option
        let typed = ''
        while (true) {
            typed = await askText('Date (dd/mm/yyyy):', { currentValue: typed })
            if (typed === null) break
            if (typed.includes('/') && isValidDate(typed)) return weekDayFromDate(typed)
            screen.block(redText('Invalid date.'))
        }
    }
}

async function askField(field, values, redraw) {
    const current = values[field.name] || ''
    if (field.ask === 'date') return askDate(redraw, current)
    if (field.ask === 'weekDay') return askWeekDay(redraw, current)
    if (field.ask === 'category') {
        // TRUE antigo: fica como está enquanto não se escolher outra coisa
        const labels = ['None', ...CONFIG.SHEETS.filter(name => name !== 'Doramas'), ...(current === 'TRUE' ? ['TRUE'] : [])]
        const chosen = await askList(redraw, labels, current === 'FALSE' || !current ? 'None' : current)
        return chosen === 'None' ? 'FALSE' : chosen
    }
    redraw()
    if (field.ask === 'yesNo') {
        const answer = await askYesNoKey(yellowText(`${field.name}?`), current === 'TRUE' ? 'y' : 'n')
        return answer === null ? null : answer ? 'TRUE' : 'FALSE'
    }
    if (field.ask === 'season') {
        const answer = await askText(`${field.name} (empty = 1):`, { currentValue: current, allowEmpty: true })
        return answer === null ? null : answer || '1'
    }
    return askText(`${field.name} (empty = none):`, { currentValue: current, allowEmpty: true })
}

// Uma pergunta por ecrã, com o resumo das respostas no topo
async function askAllFields(sheetName) {
    const fields = TABLES[sheetName]
    const values = {}
    let step = 0
    let warning = ''
    while (step < fields.length) {
        const field = fields[step]
        const redraw = () => {
            screen.clear()
            printMainTitle(`ADD ${itemName(sheetName).toUpperCase()} - ${sheetName}`)
            if (step > 0) {
                screen.block(yellowText('[RESUMO]'))
                screen.block(fields.slice(0, step).map(done => summaryLine(done.name, values[done.name])))
            }
            screen.block(purpleText(`[${step + 1}/${fields.length}] ${field.name}`))
            screen.add(dimText(field.help))
            if (warning) screen.block(redText(warning))
        }
        const answer = await askField(field, values, redraw)
        process.stdout.write(SHOW_CURSOR)
        warning = ''
        if (answer === null) {
            if (step === 0) return null
            step--
            continue
        }
        values[field.name] = answer
        if (field.name === 'Alternative Title' && !hasName(values)) {
            warning = 'Write at least one name (Main or Alternative). Esc = back to Main Title.'
            continue
        }
        step++
    }
    return values
}

// Escolhe onde a temporada entra na folha de categoria. Devolve null com Esc
async function planCategory(values) {
    const sheetName = values['Category']
    const seasonName = rowName(values)
    screen.block(dimText(`Reading ${sheetName}...`))
    const rows = (await runExcel({ action: 'read', sheet: sheetName })).rows
    const animes = groupAnimes(rows)

    const link = values['Source'] || ''
    const duplicate = rows.find(row => row.season.toLowerCase() === seasonName.toLowerCase())
    if (duplicate) {
        screen.block(yellowText(`"${seasonName}" is already in ${sheetName}. It will not be added again.`))
        await waitOrBack()
        return { sheetName, alreadyThere: true }
    }

    const startsLike = (anime, field, key) => anime[key]
        && anime[key] !== 'NO JAPAN TITLE'
        && (values[field] || '').toLowerCase().startsWith(anime[key].toLowerCase())
    let matches = animes.filter(anime => startsLike(anime, 'Main Title', 'main') || startsLike(anime, 'Alternative Title', 'alt'))

    while (true) {
        const chosen = await askChoiceWithArrows({
            drawScreen: () => {
                screen.clear()
                printMainTitle(`ADD TO ${sheetName}`)
                screen.block(summaryLine('Season', seasonName))
            },
            heading: yellowText('Add below which anime?'),
            options: [
                ...matches.map(anime => ({ anime, label: `${animeName(anime)} (${anime.seasons.length} seasons)` })),
                { search: true, label: 'Search another' },
                { isNew: true, label: 'New anime (end of list)' }
            ],
            renderOption: renderLabel
        })
        process.stdout.write(SHOW_CURSOR)
        if (!chosen) return null

        if (chosen.search) {
            const search = await askText('Name:', { allowEmpty: true })
            if (search === null) continue
            matches = animes.filter(anime =>
                [anime.main, anime.alt].some(text => text.toLowerCase().includes(search.toLowerCase())))
            continue
        }

        const preview = []
        if (chosen.isNew) {
            const main = values['Main Title'] || values['Alternative Title']
            animes.push({ main, alt: values['Alternative Title'] || '', seasons: [{ name: 'Season 1', link }] })
            preview.push(greenText(`+ ${main} | Season 1`))
        } else {
            const { anime } = chosen
            preview.push(...anime.seasons.map(season => `  ${season.name}`))
            if (anime.seasons.length === 1 && /^season 1$/i.test(anime.seasons[0].name)) {
                const firstSeason = await askText('Name for the first season:', { currentValue: anime.main })
                if (firstSeason === null) continue
                preview[0] = yellowText(`~ Season 1 -> ${firstSeason}`)
                anime.seasons[0].name = firstSeason
            }
            anime.seasons.push({ name: seasonName, link })
            preview.unshift(dimText(animeName(anime)))
            preview.push(greenText(`+ ${seasonName}`))
        }
        return { sheetName, rows, animes, preview }
    }
}

// Grava a linha da tabela e, se for preciso, a temporada na categoria
async function saveTable(sheetName, expectedRows, newRows, previewLines, categoryPlan) {
    screen.block(yellowText(`[PREVIEW - ${sheetName}]`))
    screen.block(previewLines)
    if (categoryPlan && !categoryPlan.alreadyThere) {
        screen.block(yellowText(`[PREVIEW - ${categoryPlan.sheetName}]`))
        screen.block(categoryPlan.preview)
    }
    if (!await askYesNoKey(yellowText('Save these changes?'), 'n')) return false
    appState.needsReload = true
    try {
        if (!appState.isTestEnvironment) screen.block(dimText(`Backup: ${backupExcel()}`))
        screen.block(dimText('Saving...'))
        if (categoryPlan && !categoryPlan.alreadyThere) {
            const response = await runExcel({
                action: 'write',
                sheet: categoryPlan.sheetName,
                expected: categoryPlan.rows,
                rows: flattenAnimes(categoryPlan.animes)
            })
            screen.block(greenText(`[OK] ${categoryPlan.sheetName} | ${response.total}`))
        }
        await runExcel({ action: 'writeTable', sheet: sheetName, columns: TABLES[sheetName], expected: expectedRows, rows: newRows })
        screen.block(greenText(`[OK] ${sheetName} saved`))
    } catch (err) {
        screen.block(redText(`[FAILED] ${err.message}`))
    }
    await waitOrBack()
    return true
}

const needsCategory = values => CONFIG.SHEETS.includes(values['Category'])

async function addTableRow(sheetName, rows) {
    const values = await askAllFields(sheetName)
    if (!values) return
    let plan = null
    if (needsCategory(values)) {
        plan = await planCategory(values)
        if (!plan) return
    }
    screen.clear()
    printMainTitle(`ADD ${itemName(sheetName).toUpperCase()} - ${sheetName}`)
    const preview = TABLES[sheetName].map(field => summaryLine(field.name, values[field.name]))
    if (sheetName === 'Watching') preview.push('', summaryLine('Full Name', fullName(values)))
    await saveTable(sheetName, rows, [...rows, values], preview, plan)
}

// Editar campo a campo, com Save no fim
async function editTableRow(sheetName, rows, rowIndex) {
    const fields = TABLES[sheetName]
    const before = rows[rowIndex]
    const values = { ...before }
    let selectedIndex = 0
    let warning = ''
    while (true) {
        const redraw = () => {
            screen.clear()
            printMainTitle(`EDIT - ${sheetName}`)
            if (warning) screen.block(redText(warning))
        }
        const options = [
            ...fields.map(field => ({ field, label: `${field.name.padEnd(LABEL_WIDTH)} : ${values[field.name] || '(empty)'}` })),
            { save: true, label: 'Save' }
        ]
        const chosen = await askChoiceWithArrows({ drawScreen: redraw, options, initialIndex: selectedIndex, renderOption: renderLabel })
        process.stdout.write(SHOW_CURSOR)
        warning = ''
        if (!chosen) return false

        if (!chosen.save) {
            selectedIndex = fields.indexOf(chosen.field)
            const answer = await askField(chosen.field, values, () => {
                redraw()
                screen.block(purpleText(chosen.field.name))
                screen.add(dimText(chosen.field.help))
            })
            if (answer !== null) values[chosen.field.name] = answer
            continue
        }

        selectedIndex = fields.length
        const changed = fields.filter(field => (before[field.name] || '') !== (values[field.name] || ''))
        if (changed.length === 0) return false
        if (!hasName(values)) {
            warning = 'Write at least one name (Main or Alternative).'
            continue
        }
        let plan = null
        if (needsCategory(values) && changed.some(field => field.name === 'Category')) {
            plan = await planCategory(values)
            if (!plan) continue
        }
        redraw()
        const preview = changed.map(field => yellowText(`~ ${field.name}: ${before[field.name] || '(empty)'} -> ${values[field.name] || '(empty)'}`))
        const newRows = rows.map((row, index) => index === rowIndex ? values : row)
        if (await saveTable(sheetName, rows, newRows, preview, plan)) return true
    }
}

// ============================================
// WATCHING -> CATEGORIA
// ============================================
const sameTitle = (row, anime) => [row['Main Title'], row['Alternative Title']].filter(Boolean).some(title =>
    [anime.main, anime.alt].filter(Boolean).some(other => {
        const [a, b] = [title.toLowerCase(), other.toLowerCase()]
        return a.startsWith(b) || b.startsWith(a)
    }))

const isExactTitle = (row, anime) => [row['Main Title'], row['Alternative Title']].filter(Boolean).some(title =>
    [anime.main, anime.alt].some(other => other.toLowerCase() === title.toLowerCase()))

// Devolve true depois de tentar gravar; false se voltares para trás
async function moveToCategory(rows, rowIndex) {
    const row = rows[rowIndex]
    const seasonNumber = Number(row['Season']) || 1
    const categories = CONFIG.SHEETS.filter(name => name !== 'Doramas')
    const main = row['Main Title'] || row['Alternative Title']
    const alt = row['Alternative Title'] || ''
    const drawScreen = () => {
        screen.clear()
        printMainTitle('MOVE TO CATEGORY')
        screen.block(summaryLine('Anime', rowName(row)), summaryLine('Season', String(seasonNumber)))
    }
    drawScreen()
    // screen.block(dimText('Reading Excel...'))
    const sheets = (await runExcel({ action: 'readMany', sheet: 'Watching', sheets: categories })).sheets
    const all = categories.flatMap(sheetName => groupAnimes(sheets[sheetName]).map(anime => ({ sheetName, anime })))

    const linkFor = sheetName => CONFIG.LINK_SHEETS.includes(sheetName) ? row['Watch Source'] || '' : ''

    const save = async (sheetName, animes, preview) => {
        drawScreen()
        screen.block(yellowText(`[PREVIEW - ${sheetName}]`))
        screen.block(preview)
        screen.block(yellowText('[PREVIEW - Watching]'))
        screen.block(redText(`- ${rowName(row)}`))
        if (!await askYesNoKey(yellowText('Save these changes?'), 'n')) return false
        appState.needsReload = true
        try {
            if (!appState.isTestEnvironment) screen.block(dimText(`Backup: ${backupExcel()}`))
            screen.block(dimText('Saving...'))
            const response = await runExcel({
                action: 'move',
                sheet: 'Watching',
                columns: TABLES['Watching'],
                expected: rows,
                rows: rows.filter((other, index) => index !== rowIndex),
                target: sheetName,
                targetExpected: sheets[sheetName],
                targetRows: flattenAnimes(animes)
            })
            screen.block(greenText(`[OK] Moved to ${sheetName} | ${response.total}`))
        } catch (err) {
            screen.block(redText(`[FAILED] ${err.message}`))
        }
        await waitOrBack()
        return true
    }

    // Anime novo: escolher a categoria e entra no fim
    const addAsNew = async () => {
        const sheetName = await askList(() => {
            drawScreen()
            screen.block(redText('Anime not found in any category.'))
            screen.block(yellowText('Where should it go?'))
        }, categories.filter(name => name !== 'Hentai'))
        if (sheetName === null) return false
        const animes = groupAnimes(sheets[sheetName])
        if (animes.some(anime => isExactTitle(row, anime))) {
            screen.block(yellowText(`That anime is already in ${sheetName}. Nothing was changed.`))
            await waitOrBack()
            return false
        }
        let name = 'Season 1'
        if (seasonNumber > 1) {
            name = await askText('Season name:', { currentValue: `Season ${seasonNumber}` })
            if (name === null) return false
        }
        animes.push({ main, alt, seasons: [{ name, link: linkFor(sheetName) }] })
        return save(sheetName, animes, [greenText(`+ ${main} | ${name}`)])
    }

    if (seasonNumber <= 1) return addAsNew()

    // Temporada nova: procurar o anime em todas as folhas
    let matches = all.filter(entry => sameTitle(row, entry.anime))
    while (true) {
        const chosen = await askChoiceWithArrows({
            drawScreen,
            heading: yellowText(matches.length ? `Add Season ${seasonNumber} to which one?` : 'No anime found.'),
            options: [
                ...matches.map(({ sheetName, anime }) => ({
                    sheetName, anime, label: `${animeName(anime)} (${anime.seasons.length} seasons) - ${sheetName}`
                })),
                { search: true, label: 'Search another' },
                { isNew: true, label: 'New anime (choose category)' }
            ],
            renderOption: renderLabel
        })
        process.stdout.write(SHOW_CURSOR)
        if (!chosen) return false

        if (chosen.isNew) {
            if (await addAsNew()) return true
            continue
        }
        if (chosen.search) {
            const search = await askText('Name:')
            if (search === null) continue
            matches = all.filter(({ anime }) =>
                [anime.main, anime.alt].some(text => text.toLowerCase().includes(search.toLowerCase())))
            continue
        }

        const { sheetName, anime } = chosen
        const name = await askText('Season name:', { currentValue: `Season ${seasonNumber}` })
        if (name === null) continue
        if (anime.seasons.some(season => season.name.toLowerCase() === name.toLowerCase())) {
            screen.block(yellowText(`"${name}" is already in ${sheetName}. Nothing was changed.`))
            await waitOrBack()
            continue
        }
        // Cópia, para um Save cancelado não ficar em memória
        const animes = groupAnimes(sheets[sheetName])
        const target = animes.find(other => other.main === anime.main && other.alt === anime.alt)
        target.seasons.push({ name, link: linkFor(sheetName) })
        const preview = [
            dimText(animeName(target)),
            target.seasons.slice(0, -1).map(season => `    ${season.name}`),
            greenText(`  + ${name}`)
        ]
        if (await save(sheetName, animes, preview)) return true
    }
}

async function runRowMenu(sheetName, rows, rowIndex) {
    const row = rows[rowIndex]
    while (true) {
        const chosen = await askChoiceWithArrows({
            drawScreen: () => {
                screen.clear()
                printMainTitle(sheetName)
                screen.block(TABLES[sheetName].map(field => summaryLine(field.name, row[field.name])))
            },
            options: [
                { key: 'edit', label: 'Edit' },
                sheetName === 'Watching' && { key: 'move', label: 'Move to category' },
                { key: 'delete', label: `Delete ${itemName(sheetName)}` }
            ].filter(Boolean),
            renderOption: renderLabel
        })
        process.stdout.write(SHOW_CURSOR)
        if (!chosen) return
        if (chosen.key === 'move') {
            if (await moveToCategory(rows, rowIndex)) return
        } else if (chosen.key === 'edit') {
            if (await editTableRow(sheetName, rows, rowIndex)) return
        } else {
            const remaining = rows.filter((other, index) => index !== rowIndex)
            if (await saveTable(sheetName, rows, remaining, [redText(`- ${rowName(row)}`)], null)) return
        }
    }
}

async function runTableMenu(sheetName) {
    // Cache: dura enquanto estiveres neste menu
    let rows = null
    while (true) {
        if (!rows || appState.needsReload) {
            screen.clear()
            printMainTitle(sheetName)
            screen.block(dimText('Reading Excel...'))
            rows = (await runExcel({ action: 'readTable', sheet: sheetName, columns: TABLES[sheetName] })).rows
            appState.needsReload = false
        }
        const chosen = await askChoiceWithArrows({
            drawScreen: () => { screen.clear(); printMainTitle(sheetName) },
            heading: yellowText(`[${rows.length} ${itemName(sheetName).toUpperCase()}S]`),
            options: [
                { key: 'add', label: `Add ${itemName(sheetName)}` },
                { key: 'search', label: 'Search by name (edit / delete)' },
                { key: 'list', label: 'List all (edit / delete)' }
            ],
            renderOption: renderLabel
        })
        process.stdout.write(SHOW_CURSOR)
        if (!chosen) return
        if (chosen.key === 'add') {
            await addTableRow(sheetName, rows)
            continue
        }
        let search = ''
        if (chosen.key === 'search') {
            screen.clear()
            printMainTitle(`SEARCH - ${sheetName}`)
            search = await askText('Name:')
            if (search === null) continue
        }
        const searchText = search.toLowerCase()
        const matches = rows
            .map((row, index) => ({ index, label: rowName(row), row }))
            .filter(({ row }) => ['Main Title', 'Alternative Title']
                .some(name => (row[name] || '').toLowerCase().includes(searchText)))
        if (matches.length === 0) {
            screen.block(yellowText('Nothing found.'))
            await waitOrBack()
            continue
        }
        const entry = await askFromList({
            drawScreen: () => { screen.clear(); printMainTitle(sheetName) },
            heading: yellowText('Choose an anime'),
            options: matches,
            renderOption: renderLabel
        })
        process.stdout.write(SHOW_CURSOR)
        if (entry) await runRowMenu(sheetName, rows, entry.index)
    }
}

// ============================================
// MENUS
// ============================================
async function pickAnime(sheetName, animes, byName) {
    let search = ''
    if (byName) {
        screen.clear()
        printMainTitle(`SEARCH - ${sheetName}`)
        search = await askText('Name:')
        if (search === null) return null
    }
    const searchText = search.toLowerCase()
    const matches = animes.filter(anime =>
        [anime.main, anime.alt, ...anime.seasons.map(season => season.name)].some(text => text.toLowerCase().includes(searchText)))
    if (matches.length === 0) {
        screen.block(yellowText('No anime found.'))
        await waitOrBack()
        return null
    }
    const maxLength = Math.max(20, (process.stdout.columns || 100) - 20)
    const chosen = await askFromList({
        drawScreen: () => { screen.clear(); printMainTitle(sheetName) },
        heading: yellowText(`[${matches.length} ${itemName(sheetName).toUpperCase()}S]`),
        options: matches.map(anime => ({ anime, details: anime.seasons.map(season => season.name) })),
        renderOption: ({ anime }, isSelected) => {
            const name = animeName(anime).slice(0, maxLength)
            const count = dimText(`(${anime.seasons.length})`)
            return isSelected ? `${cyanText('>')} ${cyanText(name)} ${count}` : `  ${name} ${count}`
        }
    })
    return chosen && chosen.anime
}

// Depois de gravar volta ao menu da folha, que lê o ficheiro outra vez
async function runAnimeMenu(sheetName, rows, anime, animes) {
    const actions = { add: addSeasons, edit: editAnime, season: deleteSeason, anime: deleteAnime }
    while (true) {
        const chosen = await askChoiceWithArrows({
            drawScreen: () => {
                screen.clear()
                printMainTitle(sheetName)
                screen.block(
                    cyanText(animeName(anime)),
                    anime.main && anime.alt && dimText(anime.alt),
                    anime.seasons.map(season => `    ${season.name}${season.link ? dimText(`  ${season.link}`) : ''}`)
                )
            },
            options: [
                { key: 'add', label: 'Add season' },
                { key: 'edit', label: 'Edit' },
                anime.seasons.length > 1 && { key: 'season', label: 'Delete season' },
                { key: 'anime', label: `Delete ${itemName(sheetName)}` }
            ].filter(Boolean),
            renderOption: renderLabel
        })
        if (!chosen) return
        // Cópia, para uma alteração cancelada não ficar em memória
        const copy = structuredClone(animes)
        const target = copy[animes.indexOf(anime)]
        if (await actions[chosen.key](sheetName, rows, copy, target)) return
    }
}

async function runSheetMenu(sheetName) {
    // Cache: dura enquanto estiveres neste menu
    let rows = null
    while (true) {
        if (!rows || appState.needsReload) {
            screen.clear()
            printMainTitle(sheetName)
            screen.block(dimText('Reading Excel...'))
            rows = (await runExcel({ action: 'read', sheet: sheetName })).rows
            appState.needsReload = false
        }
        const animes = groupAnimes(rows)
        const chosen = await askChoiceWithArrows({
            drawScreen: () => { screen.clear(); printMainTitle(sheetName) },
            heading: yellowText(`[${animes.length} ${itemName(sheetName).toUpperCase()}S]`),
            options: [
                { key: 'add', label: `Add ${itemName(sheetName)}` },
                { key: 'search', label: 'Search by name (add season / edit / delete)' },
                { key: 'list', label: 'List all (add season / edit / delete)' }
            ],
            renderOption: renderLabel
        })
        if (!chosen) return
        if (chosen.key === 'add') await addAnime(sheetName, rows)
        else {
            const anime = await pickAnime(sheetName, animes, chosen.key === 'search')
            if (anime) await runAnimeMenu(sheetName, rows, anime, animes)
        }
    }
}

function startTestEnvironment() {
    fs.mkdirSync(CONFIG.TEST_FOLDER, { recursive: true })
    const testPath = path.join(CONFIG.TEST_FOLDER, path.basename(CONFIG.EXCEL_PATH))
    fs.copyFileSync(CONFIG.EXCEL_PATH, testPath)
    appState.isTestEnvironment = true
}

async function runDeleteTestFolder() {
    screen.clear()
    printMainTitle('DELETE TEST FOLDER')
    screen.block(cyanText(CONFIG.TEST_FOLDER))
    if (!await askYesNoKey(yellowText('Delete the test folder? The official file is not touched.'), 'y')) return
    try {
        fs.rmSync(CONFIG.TEST_FOLDER, { recursive: true, force: true })
        // Sem a cópia de teste não há onde trabalhar: sair do ambiente de teste
        appState.isTestEnvironment = false
        screen.block(greenText('[OK] Test folder deleted'))
    } catch (err) {
        screen.block(redText(`[FAILED] ${err.message}`))
    }
    await waitOrBack('Press enter to return to the menu...')
}

async function runMainMenu() {
    while (true) {
        const entry = sheetName => ({ sheetName, label: sheetName })
        const spacer = { spacer: true }
        const options = [
            entry('Watching'), entry('Upcoming'), spacer,
            ...CONFIG.SHEETS.map(entry)
        ]
        if (!appState.isTestEnvironment) options.unshift({ test: true, label: 'Test Environment' })
        else options.push({ deleteTest: true, label: `Delete Test Folder (${path.basename(CONFIG.TEST_FOLDER)})` })
        const chosen = await askChoiceWithArrows({
            drawScreen: () => { screen.clear(); printMainTitle() },
            options,
            renderOption: (option, isSelected) => {
                if (option.spacer) return ' '
                if (option.deleteTest) return isSelected ? redText(`> ${option.label}`) : `  ${redText(option.label)}`
                if (option.test) return isSelected ? greenText(`> ${option.label}`) : `  ${greenText(option.label)}`
                return isSelected ? purpleText(`> ${option.label}`) : `  ${option.label}`
            },
            hintText: yellowText('Choose an option') + '\n' + dimText(`Up/Down = move | Enter = select | Esc = ${appState.isTestEnvironment ? 'back' : 'exit'}`)
        })
        if (!chosen) {
            if (!appState.isTestEnvironment) break
            appState.isTestEnvironment = false
        } else if (chosen.test) startTestEnvironment()
        else if (chosen.deleteTest) await runDeleteTestFolder()
        else if (TABLES[chosen.sheetName]) await runTableMenu(chosen.sheetName)
        else await runSheetMenu(chosen.sheetName)
    }
    screen.end()
}

process.on('exit', () => {
    if (process.stdout.isTTY) process.stdout.write(SHOW_CURSOR)
})

runMainMenu().catch(err => {
    screen.block(redText(`Erro inesperado: ${err.message}`))
    screen.end()
    process.exit(1)
})