// O editor livre da aba Notes: digita-se direto, Enter quebra a linha e cada
// tecla já grava. Adaptado do editor de notas do cc-todo (licença MIT).
//
// A linha onde está o cursor aparece como texto cru, quebrada na largura do
// painel; as outras aparecem como o markdown que formam. Cada edição é postada
// ao register.ts, que grava em "## Notas" no CADERNO.md.
//
// O cursor só aparece enquanto o editor tem o teclado. Um módulo destes sabe
// quando recebe uma tecla ou um clique, mas não quando o teclado vai para outro
// lugar: o register.ts ouve isso e conta em `saidas`. O editor tem o teclado
// enquanto a contagem for a mesma de quando o pegou. Esc devolve o teclado ao
// prompt sem avisar ninguém; então, depois que uma tecla chegou com o painel em
// foco (`viuPainel`), o painel perder o foco também é o editor perdendo.
import type { ClientKeyEvent, ClientModule, ClientPointerEvent } from 'claude-code'

type Props = { texto: string; saidas: number; painelEmFoco: boolean; exemplo: string }
// `cursor` conta caracteres desde o início do texto; `pegouEm` é a contagem de
// `saidas` de quando o editor pegou o teclado pela última vez.
type Estado = { texto: string; cursor: number; pegouEm?: number; viuPainel?: true }
// Uma linha como é desenhada: os caracteres de `inicio` até `fim`.
type Linha = { inicio: number; fim: number }

const COLUNAS_ANTES_DO_LAYOUT = 30
const CINZA = 'inactive'
// Teclas com nome, que não digitam nada aqui.
const SEM_USO = ['escape', 'pageup', 'pagedown', 'insert', 'wheelup', 'wheeldown']

// Caracteres largos (ideogramas, emoji) ocupam duas células no terminal.
const largo = (c: number): boolean =>
  (c >= 0x1100 && c <= 0x115f) ||
  (c >= 0x2e80 && c <= 0xa4cf) ||
  (c >= 0xac00 && c <= 0xd7a3) ||
  (c >= 0xf900 && c <= 0xfaff) ||
  (c >= 0xfe30 && c <= 0xfe4f) ||
  (c >= 0xff00 && c <= 0xff60) ||
  (c >= 0xffe0 && c <= 0xffe6) ||
  (c >= 0x1f300 && c <= 0x1faff) ||
  (c >= 0x20000 && c <= 0x3fffd)
const celulas = (c: string): number => (largo(c.codePointAt(0) ?? 0) ? 2 : 1)

/** Quebra o texto nas linhas desenhadas, cada uma com no máximo `colunas` células. */
function quebrar(cs: string[], colunas: number): Linha[] {
  const linhas: Linha[] = []
  let inicio = 0
  let usadas = 0
  cs.forEach((c, i) => {
    if (c === '\n') {
      linhas.push({ inicio, fim: i })
      inicio = i + 1
      usadas = 0
      return
    }
    const n = celulas(c)
    if (usadas + n > colunas) {
      linhas.push({ inicio, fim: i })
      inicio = i
      usadas = 0
    }
    usadas += n
  })
  linhas.push({ inicio, fim: cs.length })
  return linhas
}

// Um cursor na emenda de uma linha quebrada pertence à linha que começa ali.
function linhaDoCursor(linhas: Linha[], cursor: number): number {
  let achada = 0
  linhas.forEach((l, i) => {
    if (l.inicio <= cursor) achada = i
  })
  return achada
}

const celulasAntes = (cs: string[], l: Linha, cursor: number) => cs.slice(l.inicio, cursor).reduce((s, c) => s + celulas(c), 0)

// A posição em `l` mais perto de `alvo` células a partir da esquerda.
function cursorEm(cs: string[], l: Linha, alvo: number): number {
  let pos = l.inicio
  let passadas = 0
  while (pos < l.fim) {
    const prox = passadas + celulas(cs[pos] ?? '')
    if (prox > alvo) break
    passadas = prox
    pos += 1
  }
  return pos
}

const EditorNotas: ClientModule<Props, Estado> = (props, surface) => {
  const { Box, Text, Markdown } = surface.elements
  // A linha mais larga deixa uma célula para o cursor no fim.
  const colunas = Math.max(8, surface.columns === 0 ? COLUNAS_ANTES_DO_LAYOUT : surface.columns) - 1

  const atual = (): Estado => surface.state ?? { texto: props.texto, cursor: Array.from(props.texto).length }

  // Uma tecla que chegou mostra que o editor tem o teclado, e se o painel também tinha.
  const porTecla = (): Pick<Estado, 'pegouEm' | 'viuPainel'> => ({
    pegouEm: props.saidas,
    ...(atual().viuPainel === true || props.painelEmFoco ? { viuPainel: true as const } : {}),
  })

  const editar = (cs: string[], cursor: number) => {
    const texto = cs.join('')
    surface.setState({ texto, cursor, ...porTecla() })
    surface.post({ texto, comTeclado: true })
  }
  const mover = (cursor: number) => surface.setState({ texto: atual().texto, cursor, ...porTecla() })

  const temTeclado = atual().pegouEm === props.saidas && !(atual().viuPainel === true && !props.painelEmFoco)

  // Um clique dá o teclado ao editor.
  surface.onPointer((ev: ClientPointerEvent) => {
    if (ev.type !== 'down' || atual().pegouEm === props.saidas) return
    surface.setState({ ...atual(), pegouEm: props.saidas })
    surface.post({ comTeclado: true })
  })

  surface.onKey((ev: ClientKeyEvent) => {
    const visto = porTecla()
    if (atual().pegouEm !== visto.pegouEm || atual().viuPainel !== visto.viuPainel) {
      surface.setState({ ...atual(), ...visto })
      surface.post({ comTeclado: true })
    }
    const { texto, cursor } = atual()
    const cs = Array.from(texto)
    const linhas = quebrar(cs, colunas)
    const i = linhaDoCursor(linhas, cursor)
    const l = linhas[i] ?? { inicio: 0, fim: 0 }
    const inserir = (digitado: string) => {
      const novos = Array.from(digitado)
      editar([...cs.slice(0, cursor), ...novos, ...cs.slice(cursor)], cursor + novos.length)
    }
    const irPara = (alvo: Linha | undefined) => {
      if (alvo) mover(cursorEm(cs, alvo, celulasAntes(cs, l, cursor)))
    }

    if (ev.meta === true) return
    if (ev.ctrl === true) {
      if (ev.key === 'a') mover(l.inicio)
      if (ev.key === 'e') mover(l.fim)
      if (ev.key === 'k') editar([...cs.slice(0, cursor), ...cs.slice(l.fim)], cursor)
      if (ev.key === 'u') editar([...cs.slice(0, l.inicio), ...cs.slice(cursor)], l.inicio)
      return
    }
    switch (ev.key) {
      case 'left':
        return mover(Math.max(0, cursor - 1))
      case 'right':
        return mover(Math.min(cs.length, cursor + 1))
      case 'up':
        return irPara(linhas[i - 1])
      case 'down':
        return irPara(linhas[i + 1])
      case 'home':
        return mover(l.inicio)
      case 'end':
        return mover(l.fim)
      case 'backspace':
        if (cursor > 0) editar([...cs.slice(0, cursor - 1), ...cs.slice(cursor)], cursor - 1)
        return
      case 'delete':
        if (cursor < cs.length) editar([...cs.slice(0, cursor), ...cs.slice(cursor + 1)], cursor)
        return
      case 'return':
      case 'enter':
        return inserir('\n')
      case 'tab':
        return inserir('  ')
      case 'space':
        return inserir(' ')
      default:
        if (SEM_USO.includes(ev.key) || /^f\d{1,2}$/.test(ev.key)) return
        // Um texto colado chega como uma tecla só; as quebras viram \n.
        inserir(ev.key.replace(/\r\n?/g, '\n'))
    }
  })

  const { texto, cursor } = atual()

  // Sem o teclado, ou com a janela em segundo plano, as notas aparecem como leitura.
  if (!temTeclado || !surface.isWindowFocused) {
    return texto.trim() === '' ? Text({ color: CINZA, children: props.exemplo }) : Markdown({ text: texto })
  }

  const cs = Array.from(texto)
  const linhas = quebrar(cs, colunas)
  const linhaCursor = linhaDoCursor(linhas, cursor)

  const desenhar = (l: Linha, i: number) => {
    const parte = cs.slice(l.inicio, l.fim)
    if (i !== linhaCursor) return Box({ flexDirection: 'row', children: [Text({ children: parte.length === 0 ? ' ' : parte.join('') })] })
    const em = cursor - l.inicio
    return Box({
      flexDirection: 'row',
      children: [
        Text({ children: parte.slice(0, em).join('') }),
        Text({ inverse: true, children: parte[em] ?? ' ' }),
        Text({ children: parte.slice(em + 1).join('') }),
        ...(texto === '' ? [Text({ color: CINZA, children: ' ' + props.exemplo })] : []),
      ],
    })
  }

  // As linhas do texto (de \n a \n), para achar o trecho mostrado como texto cru.
  const trechos: Linha[] = []
  let ini = 0
  cs.forEach((c, i) => {
    if (c !== '\n') return
    trechos.push({ inicio: ini, fim: i })
    ini = i + 1
  })
  trechos.push({ inicio: ini, fim: cs.length })
  const fonte = (t: Linha) => cs.slice(t.inicio, t.fim).join('')
  const cerca = (t: Linha) => fonte(t).trimStart().startsWith('```')

  // Mostradas cruas: a linha do cursor, ou o bloco de código inteiro em que ele está,
  // que não seria lido como bloco com uma linha a menos.
  let primeira = 0
  trechos.forEach((t, i) => {
    if (t.inicio <= cursor) primeira = i
  })
  let ultima = primeira
  const cercasAntes = trechos.slice(0, primeira).filter(cerca).length
  const doCursor = trechos[primeira]
  if (cercasAntes % 2 === 1 || (doCursor !== undefined && cerca(doCursor))) {
    if (cercasAntes % 2 === 1) {
      while (primeira > 0) {
        primeira -= 1
        const t = trechos[primeira]
        if (t !== undefined && cerca(t)) break
      }
    }
    const fechando = cercasAntes % 2 === 1 && ultima !== primeira ? doCursor !== undefined && cerca(doCursor) : false
    if (trechos[primeira] !== undefined && !fechando) {
      while (ultima < trechos.length - 1) {
        ultima += 1
        const t = trechos[ultima]
        if (t !== undefined && cerca(t)) break
      }
    }
  }

  const iniFonte = trechos[primeira]?.inicio ?? 0
  const fimFonte = trechos[ultima]?.fim ?? cs.length
  const antes = cs.slice(0, Math.max(0, iniFonte - 1)).join('')
  const depois = cs.slice(fimFonte + 1).join('')
  const crus = linhas.map((l, i) => ({ l, i })).filter(({ l }) => l.inicio >= iniFonte && l.inicio <= fimFonte)

  return Box({
    flexDirection: 'column',
    children: [
      ...(antes.trim() !== '' ? [Markdown({ text: antes })] : []),
      ...crus.map(({ l, i }) => desenhar(l, i)),
      ...(depois.trim() !== '' ? [Markdown({ text: depois })] : []),
    ],
  })
}

export default EditorNotas
