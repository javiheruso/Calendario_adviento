import { getAsset, type AssetId } from '../../domain/assets'
import { AssetGlyph } from '../AssetGlyph'

export interface MathEquationSymbol {
  readonly asset: AssetId
  readonly label: string
}

interface MathEquationProps<S extends string> {
  readonly terms: readonly {
    readonly symbol: S
    readonly sign: 1 | -1
  }[]
  readonly result: S
  readonly symbols: Readonly<Record<S, MathEquationSymbol>>
}

function equationLabel<S extends string>(
  terms: MathEquationProps<S>['terms'],
  result: S,
  symbols: Readonly<Record<S, MathEquationSymbol>>,
): string {
  const parts = terms.map((term, index) => {
    const label = symbols[term.symbol].label

    if (index === 0) {
      return term.sign === -1 ? `menos ${label}` : label
    }

    return `${term.sign === 1 ? 'más' : 'menos'} ${label}`
  })

  return `${parts.join(' ')} igual a ${symbols[result].label}`
}

/**
 * Visual equation shared by the day 14 chest and the day 24 intelligence
 * crystal. Only illustrations and operators are visible; the accessible name
 * spells the symbols so a screen reader still gets the equivalent clue.
 */
export function MathEquation<S extends string,>({
  terms,
  result,
  symbols,
}: MathEquationProps<S>) {
  return (
    <div className="math-equation" role="img" aria-label={equationLabel(terms, result, symbols)}>
      {terms.map((term, index) => (
        <span className="math-equation__term" key={`${term.symbol}-${index}`}>
          {index > 0 ? (
            <span className="math-equation__operator" aria-hidden="true">
              {term.sign === 1 ? '+' : '−'}
            </span>
          ) : term.sign === -1 ? (
            <span className="math-equation__operator" aria-hidden="true">
              −
            </span>
          ) : null}
          <span className="math-equation__symbol" aria-hidden="true">
            <AssetGlyph asset={getAsset(symbols[term.symbol].asset)} label={false} />
          </span>
        </span>
      ))}
      <span className="math-equation__operator" aria-hidden="true">
        =
      </span>
      <span className="math-equation__symbol math-equation__result" aria-hidden="true">
        <AssetGlyph asset={getAsset(symbols[result].asset)} label={false} />
      </span>
    </div>
  )
}
