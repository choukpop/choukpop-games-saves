
/**
 * meal_calendar.js — calendário de refeições no terminal (semana a semana, segunda a domingo)
 * node meal_calendar.js
 * node meal_calendar.js --help
 */
'use strict'

const fs = require('fs')
const path = require('path')
const util = require('util')
const readline = require('readline')

// ============================================================================
// CONFIGURAÇÕES
// ============================================================================
const STATE_FILE = path.join(__dirname, 'meals_state.json')

// CHANGE COLORS
// DEV_MODE = true -> a pergunta de calendário expirado aparece SEMPRE (ignora a data de hoje)
const DEV_MODE = false

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MEAL_COLUMNS = [{ key: 'lunch', title: 'Lunch' }, { key: 'dinner', title: 'Dinner' }]
const MEAL_KEYS = MEAL_COLUMNS.map(function (column) { return column.key })

// ============================================================================
// CONSTANTES E UTILITÁRIOS DE CORES
// ============================================================================
function hexToRgb(hex) {
    const h = hex.replace('#', '')
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

function getLuminance(hex) {
    const [r, g, b] = hexToRgb(hex).map(function (v) {
        const s = v / 255
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function getContrastText(bgHex, threshold = 0.5) {
    return getLuminance(bgHex) < threshold ? '#ffffff' : '#000000'
}

function c(format, text) {
    if (!process.stdout.isTTY) return text

    if (format && typeof format === 'object' && !Array.isArray(format)) {
        const { bg, fg, styles = [] } = format
        const effectiveFg = fg ?? (bg ? getContrastText(bg) : null)
        const fgStyles = effectiveFg ? [effectiveFg, ...styles] : styles
        const styled = util.styleText(fgStyles.length ? fgStyles : ['reset'], text)
        if (!bg) return styled
        const [r, g, b] = hexToRgb(bg)
        return `\x1b[48;2;${r};${g};${b}m${styled}\x1b[0m`
    }

    return util.styleText(format, text)
}

function color(hex, text, options = {}) {
    const { bg = false, styles = ['bold'] } = options
    if (!process.stdout.isTTY) return text
    if (bg) return c({ bg: hex, styles }, text)
    return c([hex, ...styles], text)
}

function clrWhite(text, options) { return color('#ffffff', text, options) }
function clrGreen(text, options) { return color('#4caf50', text, options) }
function clrRed(text, options) { return color('#f44336', text, options) }
function clrDim(text, options) { return color('#888888', text, options) }
function clrCyan(text, options) { return color('#00bcd4', text, options) }
function clrYellow(text, options) { return color('#ffeb3b', text, options) }
function clrBlue(text, options) { return color('#2196f3', text, options) }
function clrPurple(text, options) { return color('#9c27b0', text, options) }
function noColor(text) { return text }

// ============================================================================
// DATAS
// ============================================================================
function parseDate(text) {
    if (typeof text !== 'string') {
        throw new Error(`Data inválida: esperava string 'dd/mm/yyyy', recebi ${typeof text}.`)
    }
    const parts = text.split('/').map(Number)
    if (parts.length !== 3 || parts.some(Number.isNaN)) {
        throw new Error(`Data inválida "${text}". Usa dd/mm/yyyy.`)
    }
    const [day, month, year] = parts
    return new Date(year, month - 1, day)
}

function toDate(value) {
    if (value instanceof Date) return value
    if (typeof value === 'number') return new Date(value)
    return parseDate(value)
}

function addDays(date, amount) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount)
}

function getWeekdayIndex(date) {
    return (date.getDay() + 6) % 7
}

function getMondayOfWeek(date) {
    return addDays(date, -getWeekdayIndex(date))
}

function formatShortDate(date) {
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`
}

function formatFullDate(date) {
    return `${formatShortDate(date)}/${date.getFullYear()}`
}

// ============================================================================
// SEMANAS
// ============================================================================
function formatMealText(value) {
    return String(value ?? '').trim() || '-'
}

function buildWeeks(startDate, weekList) {
    startDate = toDate(startDate)

    const firstMonday = getMondayOfWeek(startDate)
    let dayCounter = 0
    return weekList.map(function (week, weekIndex) {
        const monday = addDays(firstMonday, weekIndex * 7)
        const firstDayOffset = weekIndex === 0 ? getWeekdayIndex(startDate) : 0
        const maxDays = 7 - firstDayOffset

        if (week.meals.length > maxDays) {
            throw new Error(`${week.name}: tem ${week.meals.length} dias mas só cabem ${maxDays} nessa semana.`)
        }

        const days = WEEKDAY_NAMES.map(function (weekdayName, weekdayIndex) {
            const dayMeals = week.meals[weekdayIndex - firstDayOffset]
            const day = {
                weekdayName,
                date: addDays(monday, weekdayIndex),
                dayMeals,
                id: null
            }
            // Só atribui ID a dias que têm refeições definidas (dias válidos do calendário)
            if (dayMeals) {
                dayCounter += 1
                day.id = dayCounter
            }
            return day
        })
        return { monday, days }
    })
}

// ============================================================================
// ESTADO (tudo vive no meals_state.json)
// ============================================================================
function getMealKey(date, mealKey) {
    return `${formatFullDate(date)}|${mealKey}`
}

function isMealDone(doneList, date, mealKey) {
    const dateStr = formatFullDate(date)
    const entry = doneList.find(function (item) { return item.date === dateStr })
    return entry ? Boolean(entry.meals?.[mealKey]) : false
}

function markMealDone(doneList, date, mealKey) {
    const dateStr = formatFullDate(date)
    let entry = doneList.find(function (item) { return item.date === dateStr })
    if (!entry) {
        entry = { date: dateStr, meals: { lunch: false, dinner: false } }
        doneList.push(entry)
    }
    entry.meals[mealKey] = true
}

function unmarkMealDone(doneList, date, mealKey) {
    const dateStr = formatFullDate(date)
    const entry = doneList.find(function (item) { return item.date === dateStr })
    if (entry) {
        entry.meals[mealKey] = false
    }
}

function loadState() {
    if (!fs.existsSync(STATE_FILE)) return { startDate: null, meals: [], done: [] }
    try {
        const rawState = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))

        if (Array.isArray(rawState)) {
            return { startDate: null, meals: [], done: [] }
        }

        if (!rawState || typeof rawState !== 'object') throw new Error('o ficheiro devia conter um objeto')
        let done = rawState.done ?? []
        if (!Array.isArray(done)) throw new Error('"done" devia ser uma lista')

        // Converter formato antigo de done (array de strings "dd/mm/yyyy|lunch") para novo formato
        if (done.length > 0 && typeof done[0] === 'string') {
            const converted = []
            for (const key of done) {
                const [dateStr, mealKey] = key.split('|')
                if (dateStr && mealKey) {
                    let entry = converted.find(function (item) { return item.date === dateStr })
                    if (!entry) {
                        entry = { date: dateStr, meals: { lunch: false, dinner: false } }
                        converted.push(entry)
                    }
                    entry.meals[mealKey] = true
                }
            }
            done = converted
        }

        const rawMeals = Array.isArray(rawState.meals)
            ? { startDate: rawState.startDate, weeks: rawState.meals }
            : (rawState.meals ?? {})
        const weeks = rawMeals.weeks ?? []
        if (!Array.isArray(weeks)) throw new Error('"meals.weeks" devia ser uma lista')
        if (weeks.length > 0 && !rawMeals.startDate) throw new Error('falta o "meals.startDate"')

        const loadedState = { startDate: rawMeals.startDate ?? null, meals: weeks, done: done }
        normalizeCalendar(loadedState)
        return loadedState
    } catch (error) {
        throw new Error(`Não consegui ler ${path.basename(STATE_FILE)}: ${error.message}`)
    }
}

function saveState(state) {
    const fileContent = {
        meals: {
            startDate: state.startDate,
            weeks: state.meals
        },
        done: state.done
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(fileContent, null, 4) + '\n')
}

// ============================================================================
// ARGUMENTOS
// ============================================================================
function printHelp() {
    function helpLine(cmd, args, desc) {
        const col1 = cmd.padEnd(12);
        const col2 = args.padEnd(32);

        const styledCmd = clrYellow(col1);
        const styledArgs = args ? clrPurple(col2) : ' '.repeat(32);
        const styledDesc = clrWhite(desc);

        return '  ' + styledCmd + styledArgs + styledDesc;
    }

    function helpExtra(text) {
        return ' '.repeat(50) + clrDim(text);
    }

    function helpExample(cmdArgs, comment) {
        const col1 = cmdArgs.padEnd(64);
        const styledCmd = clrDim(col1);
        const styledComment = clrGreen(comment);

        return '  ' + styledCmd + styledComment;
    }

    console.log('\n' + clrWhite('OPÇÕES DISPONÍVEIS:'));

    console.log(helpLine('--complete', '"<dia> [refeição], ..."', 'marca como feito. Obrigatório usar aspas.'));
    console.log(helpExtra('podes separar por vírgulas e especificar a refeição (lunch/dinner) por bloco.'));
    console.log(helpExtra('se não especificares a refeição, marca o almoço e o jantar desse dia.'));
    console.log(helpExtra('o dia pode ser dd/mm ou #N. Com #N usa sempre aspas (senão o terminal ignora-o).'));

    console.log(helpLine('--undo', '"<dia> [refeição], ..."', 'desmarca (mesma lógica do --complete).'));
    console.log(helpExtra('aceita blocos separados por vírgulas e a refeição opcional em cada um.'));
    console.log(helpLine('--reset', '', 'apaga todas as refeições marcadas como feitas'));

    console.log(helpLine('--create', '"weekX | data | ..."', 'cria/atualiza semanas no meals_state.json.'));
    console.log(helpExtra('podes usar vários --create no mesmo comando.'));
    console.log(helpExtra('Uma semana com o mesmo nome é substituída; as outras ficam como estão.'));
    console.log(helpExtra('O separador de dias é o ' + clrCyan('|') + ', e a divisão lunch/dinner é o ' + clrCyan(';')));
    console.log(helpExtra('A data (dd/mm/yyyy) só é aceite na week1 e define o início do calendário.'));
    console.log(helpExtra('Com uma data ou #N no início ("04/12 | ..." / "#3 | ...") altera só esse dia (e os seguintes, um por parte).'));
    console.log(helpExtra('Nesse modo, um lado vazio mantém o que lá estava e ' + clrCyan('-') + ' apaga essa refeição.'));

    console.log(helpLine('--edit', '"data | refeição | nome"', 'edita uma refeição específica.'));
    console.log(helpExtra('Se a refeição não existir, cria-a; se existir, substitui.'));
    console.log(helpExtra('O dia pode ser dd/mm[/yyyy] ou #N (o ID que aparece na tabela).'));
    console.log(helpExtra('Se usares ' + clrYellow('--edit') + ' sem argumentos, abre o modo interativo.'));
    console.log(helpExtra('No modo interativo não uses aspas: escreve só #1 | lunch | arroz.'));

    console.log(helpLine('--remove', '"dia [| refeição]"', 'remove um dia ou só uma refeição.'));
    console.log(helpExtra('O dia pode ser #N ou dd/mm. Sem refeição, remove o dia todo.'));
    console.log(helpExtra('Com lunch ou dinner, remove só essa parte (e a marcação de feito).'));
    console.log(helpExtra('Remover um dia renumera os IDs (#N) dos seguintes.'));
    console.log(helpExtra('Em vários --remove/--edit no mesmo comando, os #N são os da tabela antes do comando.'));
    console.log(helpExtra('podes usar vários --remove no mesmo comando.'));

    console.log(helpLine('--help', '', 'mostra este menu de ajuda'));

    console.log('\n' + clrWhite('EXEMPLOS DE --complete e --undo:'));
    console.log(helpExample('node alone_time.js --complete 16/11 lunch', ''));
    console.log(helpExample('node alone_time.js --complete 16/11', ''));
    console.log(helpExample('node alone_time.js --complete "#1 lunch, #2"', ''));
    console.log(helpExample('node alone_time.js --complete "#3, 30/11 dinner"', ''));
    console.log(helpExample('node alone_time.js --undo "#3"', ''));
    console.log(helpExample('node alone_time.js --undo 16/11 lunch', ''));
    console.log(helpExample('node alone_time.js --undo 16/11', ''));

    console.log('\n' + clrWhite('EXEMPLOS DE --create:'));
    console.log(helpExample('# Criar apenas a week1 (com data de início):', ''));
    console.log(helpExample('node alone_time.js --create "week1 | 16/11/2026 | cachorro; sopa | lasanha; sopa"', ''));
    console.log(helpExample('# Criar a week1 e a week2 ao mesmo tempo:', ''));
    console.log(helpExample('node alone_time.js --create "week1 | 16/11/2026 | cachorro; sopa" --create "week2 | massa; peixe"', ''));
    console.log(helpExample('# Mais tarde, juntar a week3 ao que já está guardado:', ''));
    console.log(helpExample('node alone_time.js --create "week3 | arroz; sopa | peixe; sopa"', ''));
    console.log(helpExample('# Alterar só um dia (almoço e jantar de 04/12):', ''));
    console.log(helpExample('node alone_time.js --create "04/12 | teste; teste"', ''));
    console.log(helpExample('node alone_time.js --create "04/12 | ; jantar nova"', '(só o jantar)'));

    console.log('\n' + clrWhite('EXEMPLOS DE --edit:'));
    console.log(helpExample('# Editar o almoço de 30/11 para "arroz de pato":', ''));
    console.log(helpExample('node alone_time.js --edit "30/11/2026 | lunch | arroz de pato"', ''));
    console.log(helpExample('# Editar vários dias ao mesmo tempo:', ''));
    console.log(helpExample('node alone_time.js --edit "30/11/2026 | lunch | frango" --edit "01/12/2026 | dinner | peixe"', ''));
    console.log(helpExample('# Também podes usar o ID do dia (#N):', ''));
    console.log(helpExample('node alone_time.js --edit "#1 | lunch | arroz de pato"', ''));
    console.log(helpExample('# Apagar uma refeição (usar "-" como nome):', ''));
    console.log(helpExample('node alone_time.js --edit "30/11/2026 | dinner | -"', ''));
    console.log(helpExample('# Abrir o modo interativo (mostra a tabela só com dias preenchidos):', ''));
    console.log(helpExample('node alone_time.js --edit', ''));

    console.log('\n' + clrWhite('EXEMPLOS DE --remove:'));
    console.log(helpExample('# Remover o dia todo (almoço e jantar):', ''));
    console.log(helpExample('node alone_time.js --remove "#1"', ''));
    console.log(helpExample('node alone_time.js --remove "30/11"', ''));
    console.log(helpExample('# Remover só uma refeição:', ''));
    console.log(helpExample('node alone_time.js --remove "#1 | lunch"', ''));
    console.log(helpExample('node alone_time.js --remove "30/11 | dinner"', ''));
    console.log(helpExample('# Vários de uma vez:', ''));
    console.log(helpExample('node alone_time.js --remove "#1 | lunch" --remove "#2"', ''));
    console.log()
}

function findDay(weeks, dateText) {
    const allDays = weeks.flatMap(function (week) { return week.days })

    // Suporte para IDs: #1, #2, ...
    const idMatch = /^#(\d+)$/.exec(dateText ?? '')
    if (idMatch) {
        const id = Number(idMatch[1])
        const foundById = allDays.find(function (item) { return item.id === id })
        if (!foundById) throw new Error(`O dia #${id} não existe no calendário.`)
        return foundById
    }

    const match = /^(\d{1,2})\/(\d{1,2})$/.exec(dateText ?? '')
    if (!match) throw new Error(`Data inválida "${dateText ?? ''}". Usa dd/mm (ex: 16/11) ou #N (ex: #3).`)
    const day = Number(match[1])
    const month = Number(match[2])
    const foundDay = allDays.find(function (item) {
        return item.date.getDate() === day && item.date.getMonth() + 1 === month
    })
    if (!foundDay) throw new Error(`O dia ${dateText} não está em nenhuma semana do calendário.`)
    return foundDay
}

function applyMarkCommand(command, weeks, doneList, rawArgsString) {
    const allDays = weeks.flatMap(function (week) { return week.days })

    if (!rawArgsString || !rawArgsString.trim()) {
        throw new Error(`Indica pelo menos um dia e a refeição (ex: "#1 lunch" ou "#1, #2").`)
    }

    // Separa por vírgulas para obter os blocos (ex: ["#1", "#2 lunch"])
    const blocks = rawArgsString.split(',').map(b => b.trim()).filter(Boolean)
    if (blocks.length === 0) {
        throw new Error(`Formato inválido. Usa: "#1 lunch, #2"`)
    }

    const results = []

    for (const block of blocks) {
        // Divide o bloco em palavras (ex: "#1 lunch" -> ["#1", "lunch"])
        const parts = block.split(/\s+/)
        if (parts.length === 0 || parts.length > 2) {
            throw new Error(`Bloco inválido "${block}". Usa "dia" ou "dia refeição".`)
        }

        const target = parts[0]
        const mealName = parts[1] ? parts[1].toLowerCase() : null

        if (mealName && !MEAL_KEYS.includes(mealName)) {
            throw new Error(`Refeição inválida "${mealName}" em "${block}". Usa lunch ou dinner.`)
        }

        let day = null
        const idMatch = /^#(\d+)$/.exec(target)

        // Encontra o dia (por ID ou por data)
        if (idMatch) {
            const id = Number(idMatch[1])
            day = allDays.find(d => d.id === id)
            if (!day) throw new Error(`O dia #${id} não existe no calendário.`)
        } else {
            const match = /^(\d{1,2})\/(\d{1,2})$/.exec(target)
            if (!match) throw new Error(`Data inválida "${target}". Usa dd/mm (ex: 16/11) ou #N (ex: #3).`)
            const dayNum = Number(match[1])
            const monthNum = Number(match[2])
            day = allDays.find(d => d.date.getDate() === dayNum && d.date.getMonth() + 1 === monthNum)
            if (!day) throw new Error(`O dia ${target} não está em nenhuma semana do calendário.`)
        }

        const shortDate = formatShortDate(day.date)
        const dayLabel = day.id ? `#${day.id} ${shortDate}` : shortDate
        const requestedMealKeys = mealName ? [mealName] : MEAL_KEYS

        if (command === '--complete') {
            const existingMealKeys = requestedMealKeys.filter(function (mealKey) {
                return formatMealText(day.dayMeals?.[mealKey]) !== '-'
            })
            if (existingMealKeys.length === 0) {
                throw new Error(`${dayLabel} não tem ${mealName ?? 'refeições'} no calendário.`)
            }
            for (const mealKey of existingMealKeys) markMealDone(doneList, day.date, mealKey)
            results.push(`${dayLabel} (${existingMealKeys.join(' + ')})`)
        } else {
            for (const mealKey of requestedMealKeys) unmarkMealDone(doneList, day.date, mealKey)
            results.push(`${dayLabel} (${requestedMealKeys.join(' + ')})`)
        }
    }

    if (command === '--complete') {
        return `✔  Marcado como feito: ${results.join(', ')}`
    } else {
        return `↩  Desmarcado: ${results.join(', ')}`
    }
}

// ============================================================================
// TABELA
// ============================================================================
function centerText(text, width) {
    const totalPadding = Math.max(0, width - text.length)
    const leftPadding = Math.floor(totalPadding / 2)
    return ' '.repeat(leftPadding) + text + ' '.repeat(totalPadding - leftPadding)
}

function renderWeek(week, doneList, onlyWithMeals = false, showWeekHeader = false) {
    let days = week.days.map(function (day) {
        const cells = MEAL_COLUMNS.map(function (column) {
            const text = formatMealText(day.dayMeals?.[column.key])
            const hasMeal = text !== '-'
            return {
                text,
                hasMeal,
                isCompleted: hasMeal && isMealDone(doneList, day.date, column.key)
            }
        })
        // Data + ID no mesmo bloco: "#1 30/11"
        const dateText = formatShortDate(day.date)
        const idPrefix = day.id ? `#${day.id} ` : '   '
        return { weekdayName: day.weekdayName, dateText, idPrefix, cells }
    })

    if (onlyWithMeals) {
        days = days.filter(day => day.cells.some(cell => cell.hasMeal))
    }

    if (days.length === 0) return

    // Largura do bloco de data = prefixo do id + "dd/mm"
    const idPrefixWidth = Math.max(...days.map(function (day) { return day.idPrefix.length }))
    const dateWidth = idPrefixWidth + 'dd/mm'.length + 2
    const labelWidth = Math.max(...WEEKDAY_NAMES.map(function (name) { return name.length })) + 2
    const columnWidths = MEAL_COLUMNS.map(function (column, columnIndex) {
        return Math.max(column.title.length, ...days.map(function (day) { return day.cells[columnIndex].text.length })) + 2
    })
    const tableWidth = dateWidth + labelWidth + columnWidths.reduce(function (sum, width) { return sum + width }, 0) + MEAL_COLUMNS.length

    const weekTitle = `${formatShortDate(week.monday)} - ${formatShortDate(addDays(week.monday, 6))}`
    console.log(clrPurple(centerText(weekTitle, tableWidth), { bg: true }))
    if (!showWeekHeader) console.log()

    const headerCells = MEAL_COLUMNS.map(function (column, columnIndex) {
        return clrPurple(centerText(column.title, columnWidths[columnIndex]), { bg: true })
    })
    console.log(' '.repeat(dateWidth + labelWidth + 1) + headerCells.join(' '))

    for (const day of days) {
        // Junta o prefixo do id e a data num único bloco
        const dateBlock = day.idPrefix + day.dateText
        const dateLabel = clrBlue(centerText(dateBlock, dateWidth), { bg: true })
        const weekdayLabel = clrPurple(centerText(day.weekdayName, labelWidth), { bg: true })
        const cells = day.cells.map(function (cell, columnIndex) {
            const centered = centerText(cell.text, columnWidths[columnIndex])
            if (!cell.hasMeal) return clrDim(centered, { bg: true })
            if (cell.isCompleted) return clrGreen(centered, { bg: true })
            return clrRed(centered, { bg: true })
        })
        console.log(dateLabel + weekdayLabel + ' ' + cells.join(' '))
    }
}

// ============================================================================
// VERIFICAÇÃO DE CALENDÁRIO EXPIRADO
// ============================================================================
function getLastCalendarDay(startDate, weekList) {
    const weeks = buildWeeks(startDate, weekList)
    const lastWeek = weeks[weeks.length - 1]
    if (!lastWeek) return null
    const lastDay = [...lastWeek.days].reverse().find(function (day) { return day.dayMeals })
    if (!lastDay) return null
    const lastMealText = MEAL_KEYS
        .map(function (key) { return formatMealText(lastDay.dayMeals?.[key]) })
        .filter(function (text) { return text !== '-' })
        .pop() || '-'
    return { date: lastDay.date, meal: lastMealText }
}

function askYesNoKey(questionText) {
    return new Promise(function (resolve) {
        if (!(process.stdin.isTTY && process.stdout.isTTY && typeof process.stdin.setRawMode === 'function')) {
            return resolve(false)
        }
        process.stdout.write(questionText + ' ')
        process.stdin.setRawMode(true)
        process.stdin.setEncoding('utf8')
        process.stdin.resume()
        function onKey(ch) {
            const key = ch.toLowerCase()
            if (ch === '\x03') { // Ctrl+C
                process.stdout.write('\n')
                process.exit(130)
            }
            if (key === 'y' || key === 'n') {
                process.stdin.removeListener('data', onKey)
                process.stdin.setRawMode(false)
                process.stdin.pause()
                process.stdout.write('\r\x1b[K' + questionText + ' ' + (key === 'y' ? clrGreen('y') : clrRed('n')) + '\n')
                resolve(key === 'y')
            }
        }
        process.stdin.on('data', onKey)
    })
}

function resetCalendar(state) {
    state.startDate = null
    state.meals = []
    state.done = []
    saveState(state)
}

async function checkCalendarExpired(state) {
    const last = getLastCalendarDay(state.startDate, state.meals)
    if (!last) return null

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const lastDate = new Date(last.date.getFullYear(), last.date.getMonth(), last.date.getDate())
    const expired = DEV_MODE || today > lastDate

    if (!expired) return null

    console.log()
    console.log(clrYellow(`⚠ O calendário terminou a ${formatShortDate(lastDate)} ("${last.meal}").`))
    if (DEV_MODE) console.log(clrDim('  (DEV_MODE ativo — a pergunta aparece sempre)'))
    console.log()

    const wantsReset = await askYesNoKey('Queres resetar o calendário? [y/n]')
    if (!wantsReset) {
        console.log()
        return null
    }

    resetCalendar(state)

    console.log()
    console.log(clrDim('Usa --create para criar o novo calendário.'))
    console.log()

    return { message: '🗑 Calendário resetado. As refeições e as marcações foram apagadas.' }
}

// Junta os valores de cada ocorrência de uma flag repetida (ex: --edit "a" --edit "b").
function collectFlagValues(args, flag) {
    const values = []
    let currentValue = []

    for (const argument of args) {
        if (argument === flag) {
            if (currentValue.length > 0) values.push(currentValue.join(' '))
            currentValue = []
        } else if (argument.startsWith('--')) {
            continue
        } else {
            currentValue.push(argument)
        }
    }
    if (currentValue.length > 0) values.push(currentValue.join(' '))
    return values
}

function parseArguments() {
    const args = process.argv.slice(2)
    const parsed = {
        command: null,
        dateText: null,
        mealName: null,
        createRawList: null,
        editRawList: null,
        removeRawList: null,
        isInteractiveEdit: false
    }

    if (args.length === 0) return parsed

    if (args.includes('--create')) {
        parsed.command = '--create'
        parsed.createRawList = collectFlagValues(args, '--create')
    } else if (args.includes('--edit')) {
        parsed.command = '--edit'

        // Se for só `--edit` sem mais nada, ativa o modo interativo
        if (args.length === 1) {
            parsed.isInteractiveEdit = true
            return parsed
        }

        parsed.editRawList = collectFlagValues(args, '--edit')
    } else if (args.includes('--remove')) {
        parsed.command = '--remove'
        parsed.removeRawList = collectFlagValues(args, '--remove')
    } else if (args[0] === '--complete' || args[0] === '--undo') {
        parsed.command = args[0]
        parsed.rawArgs = args.slice(1).join(' ')
    } else if (args[0] === '--help' || args[0] === '--reset') {
        parsed.command = args[0]
    } else {
        parsed.command = '--unknown'
        parsed.dateText = args[0]
    }

    return parsed
}

// ============================================================================
// CRIAR CALENDÁRIO (--create)
// ============================================================================
const DATE_LIKE_PATTERN = /^\d[\d/]*$/
const DAY_DATE_PATTERN = /^\d{1,2}\/\d{1,2}(\/\d{4})?$/
const DAY_ID_PATTERN = /^#\d+$/

function parseDayText(dayText) {
    const mealParts = dayText.split(';').map(function (part) { return part.trim() })
    return { lunch: mealParts[0] || '', dinner: mealParts[1] || '' }
}

function parseDayDate(dateText, startDate) {
    const parts = dateText.split('/').map(Number)
    if (parts.length === 3) return parseDate(dateText)
    if (parts.length !== 2 || parts.some(Number.isNaN)) {
        throw new Error(`Data inválida "${dateText}". Usa dd/mm ou dd/mm/yyyy.`)
    }
    const [day, month] = parts
    const dateInStartYear = new Date(startDate.getFullYear(), month - 1, day)
    if (dateInStartYear >= startDate) return dateInStartYear

    const dateInNextYear = new Date(startDate.getFullYear() + 1, month - 1, day)
    const millisecondsPerDay = 24 * 60 * 60 * 1000
    const daysAfterStart = (dateInNextYear - startDate) / millisecondsPerDay
    return daysAfterStart <= 60 ? dateInNextYear : dateInStartYear
}

// Dia sem refeições = dia que não existe (fica sem ID). Limpa também dias e semanas vazios no fim.
function normalizeCalendar(state) {
    for (const week of state.meals) {
        week.meals = week.meals.map(function (dayMeals) {
            const hasAnyMeal = Boolean(dayMeals) && MEAL_KEYS.some(function (mealKey) {
                return formatMealText(dayMeals[mealKey]) !== '-'
            })
            return hasAnyMeal ? dayMeals : null
        })
        while (week.meals.length > 0 && week.meals[week.meals.length - 1] === null) week.meals.pop()
    }

    while (state.meals.length > 0 && state.meals[state.meals.length - 1].meals.length === 0) state.meals.pop()

    if (state.meals.length === 0) {
        state.startDate = null
        state.done = []
    }
}

// IDs (#N) tal como aparecem na tabela ANTES de o comando correr.
// Assim, vários --edit/--remove no mesmo comando usam todos a mesma numeração.
function buildDayIdMap(state) {
    const dayIdToDate = new Map()
    if (!state.startDate || state.meals.length === 0) return dayIdToDate

    for (const week of buildWeeks(state.startDate, state.meals)) {
        for (const day of week.days) {
            if (day.id) dayIdToDate.set(day.id, day.date)
        }
    }
    return dayIdToDate
}

// Aceita "#N" (ID do dia, igual ao --complete) ou dd/mm[/yyyy] e devolve a data.
function resolveDayTarget(targetText, startDate, dayIdToDate) {
    const idMatch = /^#(\d+)$/.exec(targetText ?? '')
    if (!idMatch) return parseDayDate(targetText, startDate)

    const dayId = Number(idMatch[1])
    const foundDate = dayIdToDate.get(dayId)
    if (!foundDate) throw new Error(`O dia #${dayId} não existe no calendário.`)
    return foundDate
}

function locateDay(date, startDate) {
    const millisecondsPerWeek = 7 * 24 * 60 * 60 * 1000
    const weekIndex = Math.round((getMondayOfWeek(date) - getMondayOfWeek(startDate)) / millisecondsPerWeek)
    const firstDayOffset = weekIndex === 0 ? getWeekdayIndex(startDate) : 0
    return { weekIndex, dayIndex: getWeekdayIndex(date) - firstDayOffset }
}

function setDayMeals(weeksByName, startDate, date, dayMeals) {
    if (date < startDate) {
        throw new Error(`${formatShortDate(date)} é antes do início do calendário (${formatShortDate(startDate)}).`)
    }

    const millisecondsPerWeek = 7 * 24 * 60 * 60 * 1000
    const weekIndex = Math.round((getMondayOfWeek(date) - getMondayOfWeek(startDate)) / millisecondsPerWeek)
    const firstDayOffset = weekIndex === 0 ? getWeekdayIndex(startDate) : 0
    const dayIndex = getWeekdayIndex(date) - firstDayOffset

    for (let index = 0; index <= weekIndex; index++) {
        const weekName = `week${index + 1}`
        if (!weeksByName.has(weekName)) weeksByName.set(weekName, { name: weekName, meals: [] })
    }

    const week = weeksByName.get(`week${weekIndex + 1}`)
    while (week.meals.length <= dayIndex) week.meals.push(null)
    if (!week.meals[dayIndex]) week.meals[dayIndex] = { lunch: '', dinner: '' }

    for (const mealKey of MEAL_KEYS) {
        const newText = dayMeals[mealKey]
        if (!newText) continue
        week.meals[dayIndex][mealKey] = newText === '-' ? '' : newText
    }
}

function createCalendar(rawArgumentList) {
    const state = loadState()
    const dayIdToDate = buildDayIdMap(state)
    const weeksByName = new Map(state.meals.map(function (week) { return [week.name, week] }))

    for (const rawArgument of rawArgumentList) {
        const parts = rawArgument.split('|').map(function (part) { return part.trim() })

        if (parts.length < 2) {
            throw new Error('Formato inválido. Usa: "week1 | [16/11/2026] | lunch; dinner" ou "04/12 | lunch; dinner"')
        }

        if (DAY_DATE_PATTERN.test(parts[0]) || DAY_ID_PATTERN.test(parts[0])) {
            if (!state.startDate) {
                throw new Error('Cria primeiro a week1 (com data de início) antes de alterar um dia.')
            }
            const startDate = parseDate(state.startDate)
            const firstDate = resolveDayTarget(parts[0], startDate, dayIdToDate)

            if (parts.length === 2 && (parts[1].toLowerCase() === 'remove' || parts[1] === '-')) {
                const millisecondsPerWeek = 7 * 24 * 60 * 60 * 1000
                const weekIndex = Math.round((getMondayOfWeek(firstDate) - getMondayOfWeek(startDate)) / millisecondsPerWeek)
                const firstDayOffset = weekIndex === 0 ? getWeekdayIndex(startDate) : 0
                const dayIndex = getWeekdayIndex(firstDate) - firstDayOffset

                const week = weeksByName.get(`week${weekIndex + 1}`)
                if (week && week.meals[dayIndex]) {
                    week.meals[dayIndex] = { lunch: '', dinner: '' }
                }
            } else {
                parts.slice(1).forEach(function (dayText, dayOffset) {
                    setDayMeals(weeksByName, startDate, addDays(firstDate, dayOffset), parseDayText(dayText))
                })
            }
            continue
        }

        const weekName = parts[0].toLowerCase()
        const weekMatch = /^week(\d+)$/.exec(weekName)
        if (!weekMatch) {
            throw new Error(`Nome inválido "${parts[0]}". Usa week1, week2, week3, etc., uma data (ex: 04/12) ou #N.`)
        }
        const weekNumber = parseInt(weekMatch[1], 10)

        const hasDate = DATE_LIKE_PATTERN.test(parts[1])
        const dateText = hasDate ? parts[1] : null
        const dayTexts = hasDate ? parts.slice(2) : parts.slice(1)

        if (dateText && weekNumber !== 1) {
            throw new Error(`Só a week1 leva data de início (recebi "${dateText}" na ${weekName}).`)
        }
        if (dateText) state.startDate = formatFullDate(parseDate(dateText))

        if (weekNumber === 1 && !state.startDate) {
            throw new Error(`A week1 precisa de uma data de início (ex: "week1 | 16/11/2026 | ...").`)
        }
        if (dayTexts.length === 0) {
            throw new Error(`A ${weekName} não tem nenhum dia.`)
        }

        weeksByName.set(weekName, { name: weekName, meals: dayTexts.map(parseDayText) })
    }

    const sortedWeeks = [...weeksByName.values()].sort(function (a, b) {
        return Number(a.name.slice(4)) - Number(b.name.slice(4))
    })
    sortedWeeks.forEach(function (week, weekIndex) {
        if (week.name !== `week${weekIndex + 1}`) {
            throw new Error(`Falta a week${weekIndex + 1} (as semanas têm de ser seguidas: week1, week2, ...).`)
        }
    })
    state.meals = sortedWeeks
    normalizeCalendar(state)

    const weeks = state.meals.length > 0 ? buildWeeks(state.startDate, state.meals) : []
    saveState(state)

    console.log()
    console.log(clrGreen(`✔ ${rawArgumentList.length} alteração(ões) guardada(s) em ${path.basename(STATE_FILE)}.`))
    console.log()

    for (const week of weeks) {
        renderWeek(week, state.done)
        console.log()
    }
}

// ============================================================================
// EDITAR REFEIÇÃO (--edit)
// ============================================================================
function editMeal(rawArgumentList) {
    const state = loadState()
    const dayIdToDate = buildDayIdMap(state)

    if (!state.startDate) {
        throw new Error('Cria primeiro a week1 (com data de início) antes de editar uma refeição.')
    }

    const startDate = parseDate(state.startDate)
    const weeksByName = new Map(state.meals.map(function (week) { return [week.name, week] }))

    for (const rawArgument of rawArgumentList) {
        const parts = rawArgument.split('|').map(function (part) { return part.trim() })

        if (parts.length < 3) {
            throw new Error('Formato inválido. Usa: "30/11 | lunch | nome" ou "#1 | lunch | nome"')
        }

        const dateText = parts[0]
        const mealType = parts[1].toLowerCase()
        const mealText = parts.slice(2).join('|').trim()

        if (!MEAL_KEYS.includes(mealType)) {
            throw new Error(`Tipo de refeição inválido "${parts[1]}". Usa ${MEAL_KEYS.join(' ou ')}.`)
        }

        const date = resolveDayTarget(dateText, startDate, dayIdToDate)
        if (date < startDate) {
            throw new Error(`${formatShortDate(date)} é antes do início do calendário (${formatShortDate(startDate)}).`)
        }

        const millisecondsPerWeek = 7 * 24 * 60 * 60 * 1000
        const weekIndex = Math.round((getMondayOfWeek(date) - getMondayOfWeek(startDate)) / millisecondsPerWeek)
        const firstDayOffset = weekIndex === 0 ? getWeekdayIndex(startDate) : 0
        const dayIndex = getWeekdayIndex(date) - firstDayOffset

        for (let index = 0; index <= weekIndex; index++) {
            const weekName = `week${index + 1}`
            if (!weeksByName.has(weekName)) weeksByName.set(weekName, { name: weekName, meals: [] })
        }

        const week = weeksByName.get(`week${weekIndex + 1}`)
        while (week.meals.length <= dayIndex) week.meals.push(null)
        if (!week.meals[dayIndex]) week.meals[dayIndex] = { lunch: '', dinner: '' }

        if (mealText === '-') {
            week.meals[dayIndex][mealType] = ''
            console.log()
            console.log(clrYellow(`🗑 ${formatShortDate(date)} ${mealType} apagado.`))
        } else {
            week.meals[dayIndex][mealType] = mealText
            console.log()
            console.log(clrGreen(`✔ ${formatShortDate(date)} ${mealType} atualizado para "${mealText}".`))
        }
    }

    const sortedWeeks = [...weeksByName.values()].sort(function (a, b) {
        return Number(a.name.slice(4)) - Number(b.name.slice(4))
    })
    sortedWeeks.forEach(function (week, weekIndex) {
        if (week.name !== `week${weekIndex + 1}`) {
            throw new Error(`Falta a week${weekIndex + 1} (as semanas têm de ser seguidas: week1, week2, ...).`)
        }
    })
    state.meals = sortedWeeks
    normalizeCalendar(state)

    const weeks = state.meals.length > 0 ? buildWeeks(state.startDate, state.meals) : []
    saveState(state)

    console.log()
    for (const week of weeks) {
        renderWeek(week, state.done)
        console.log()
    }
}

// ============================================================================
// REMOVER DIA OU REFEIÇÃO (--remove)
// ============================================================================
// "#1" ou "30/11"            -> remove o dia todo (almoço e jantar)
// "#1 | lunch" / "30/11 | dinner" -> remove só essa refeição
function removeMeal(rawArgumentList) {
    const state = loadState()
    const dayIdToDate = buildDayIdMap(state)

    if (!state.startDate) {
        throw new Error('O calendário está vazio. Usa --create para o criar primeiro.')
    }

    const startDate = parseDate(state.startDate)
    const weeksByName = new Map(state.meals.map(function (week) { return [week.name, week] }))
    const messages = []

    for (const rawArgument of rawArgumentList) {
        const parts = rawArgument.split('|').map(function (part) { return part.trim() })

        if (parts.length > 2 || !parts[0]) {
            throw new Error('Formato inválido. Usa: "#1" ou "30/11" (dia todo), ou "#1 | lunch" / "30/11 | dinner" (só uma refeição).')
        }

        const mealType = parts[1] ? parts[1].toLowerCase() : null
        if (mealType && !MEAL_KEYS.includes(mealType)) {
            throw new Error(`Tipo de refeição inválido "${parts[1]}". Usa ${MEAL_KEYS.join(' ou ')}.`)
        }

        const date = resolveDayTarget(parts[0], startDate, dayIdToDate)
        if (date < startDate) {
            throw new Error(`${formatShortDate(date)} é antes do início do calendário (${formatShortDate(startDate)}).`)
        }

        const { weekIndex, dayIndex } = locateDay(date, startDate)
        const week = weeksByName.get(`week${weekIndex + 1}`)
        const dayMeals = week?.meals[dayIndex]
        if (!dayMeals) {
            throw new Error(`O dia ${formatShortDate(date)} não existe no calendário.`)
        }

        if (mealType) {
            dayMeals[mealType] = ''
            unmarkMealDone(state.done, date, mealType)
        } else {
            // Dia todo: deixa de existir (sem ID) e perde as marcações de feito.
            week.meals[dayIndex] = null
            const dateText = formatFullDate(date)
            state.done = state.done.filter(function (item) { return item.date !== dateText })
        }

        messages.push(mealType
            ? `🗑 ${formatShortDate(date)} ${mealType} removido.`
            : `🗑 ${formatShortDate(date)} removido (${MEAL_KEYS.join(' + ')}).`)
    }

    normalizeCalendar(state)
    const weeks = state.meals.length > 0 ? buildWeeks(state.startDate, state.meals) : []
    saveState(state)

    console.log()
    for (const message of messages) console.log(clrYellow(message))
    console.log()
    if (weeks.length === 0) {
        console.log(clrDim('O calendário ficou vazio. Usa --create para criar um novo.'))
        console.log()
    }
    for (const week of weeks) {
        renderWeek(week, state.done)
        console.log()
    }
}

// ============================================================================
// MODO INTERATIVO DE EDIÇÃO
// ============================================================================
async function interactiveEdit() {
    const state = loadState()

    if (!state.startDate || state.meals.length === 0) {
        console.log()
        console.log(clrYellow(`⚠ O calendário está vazio. Usa --create para o criar primeiro.`))
        console.log()
        return
    }

    const weeks = buildWeeks(state.startDate, state.meals)

    console.log()
    for (const week of weeks) {
        renderWeek(week, state.done, true, true)
        console.log()
    }

    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        terminal: true
    })

    console.log(clrDim('  (Prime Enter sem escrever nada, ou Ctrl+D, para cancelar)'))
    console.log(clrDim('  Escreve sem aspas, por exemplo: #1 | lunch | arroz de pato'))
    console.log()

    let isExiting = false
    let answerReceived = false

    function cancelAndExit() {
        if (isExiting) return
        isExiting = true

        console.log()
        console.log(clrDim('Edição cancelada.'))
        console.log()
        for (const week of weeks) {
            renderWeek(week, state.done)
            console.log()
        }
        rl.close()
        process.exit(0)
    }

    rl.on('SIGINT', () => {
        console.log('')
        cancelAndExit()
    })

    rl.on('close', () => {
        if (!isExiting && !answerReceived) {
            console.log('')
            cancelAndExit()
        }
    })

    const askQuestion = (query) => new Promise(resolve => rl.question(query, resolve))

    try {
        const answer = await askQuestion(clrYellow('editar aqui: '))

        if (!answer || !answer.trim()) {
            console.log('\n')
            cancelAndExit()
        }

        answerReceived = true
        rl.close()

        const rawArg = answer.trim().replace(/^(['"])(.*)\1$/, '$2').trim()

        let finalArg = rawArg
        if (/^\d{1,2}\/\d{1,2}\s*\|/.test(rawArg)) {
            const startDate = parseDate(state.startDate)
            const match = /^(\d{1,2}\/\d{1,2})(.*)$/.exec(rawArg)
            if (match) {
                const d = match[1]
                const rest = match[2]
                const dateStr = `${d}/${startDate.getFullYear()}`
                finalArg = `${dateStr}${rest}`
            }
        }

        editMeal([finalArg])

    } catch (error) {
        if (!isExiting && !answerReceived) {
            console.log('')
            cancelAndExit()
        }
        throw error
    }
}

// ============================================================================
// MAIN
// ============================================================================
// ============================================================================
// MAIN
// ============================================================================
async function main() {
    const args = parseArguments()

    if (args.command === '--help') return printHelp()

    if (args.command === '--create') {
        if (!args.createRawList || args.createRawList.length === 0) {
            throw new Error('Falta o argumento. Usa: node alone_time.js --create "week1 | 16/11/2026 | lunch; dinner"')
        }
        return createCalendar(args.createRawList)
    }

    if (args.command === '--edit') {
        if (args.isInteractiveEdit) {
            return interactiveEdit()
        }
        if (!args.editRawList || args.editRawList.length === 0) {
            throw new Error('Falta o argumento. Usa: node alone_time.js --edit "30/11/2026 | lunch | arroz de pato"')
        }
        return editMeal(args.editRawList)
    }

    if (args.command === '--remove') {
        if (!args.removeRawList || args.removeRawList.length === 0) {
            throw new Error('Falta o argumento. Usa: node alone_time.js --remove "#1 | lunch"')
        }
        return removeMeal(args.removeRawList)
    }

    if (args.command === '--unknown') {
        throw new Error(`Argumento desconhecido "${args.dateText}". Usa --help para ver as opções.`)
    }

    const state = loadState()

    if (state.meals.length === 0 && args.command !== '--reset') {
        console.log()
        console.log(clrYellow(`⚠ O calendário está vazio. Usa --create para o criar (vê --help).`))
        console.log()
        return
    }

    // --- CORREÇÃO AQUI ---
    // Se for --reset, limpamos o estado ANTES de extrair as semanas e a lista de done
    let message = null
    if (args.command === '--reset') {
        state.done = []
        saveState(state)
        message = '🗑 Todas as refeições marcadas foram apagadas.'
    }

    // Agora as semanas e o completedMeals já refletem o reset (se aplicável)
    const weeks = buildWeeks(state.startDate, state.meals)
    const completedMeals = state.done

    // (O checkCalendarExpired fica aqui no meio, mas podes movê-lo para cima se preferires)
    const expiredResult = await checkCalendarExpired(state)
    if (expiredResult) {
        console.log(clrGreen(expiredResult.message))
        console.log()
        return
    }

    if (args.command === '--complete' || args.command === '--undo') {
        message = applyMarkCommand(args.command, weeks, completedMeals, args.rawArgs)
        saveState(state)
    }

    console.log()
    if (message) {
        console.log(clrGreen(message))
        console.log()
    }
    for (const week of weeks) {
        renderWeek(week, completedMeals)
        console.log()
    }
}

main().catch(function (error) {
    console.log('\n' + clrRed(error.message) + '\n')
    process.exitCode = 1
})
