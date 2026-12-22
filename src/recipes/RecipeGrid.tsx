import React from 'react';

export type GridStage = { instruction: number; action: string; ingredients: number[]; after: number[] };

type Props = {
    title: string;
    stages: GridStage[];
    ingredients: React.ReactNode[];
    scaleAction: (action: string) => string;
};

export const layoutRecipeGrid = (stages: GridStage[]) => {
    const rows: number[] = [];
    stages.forEach((stage) => stage.ingredients.forEach((ingredient) => {
        if (!rows.includes(ingredient)) rows.push(ingredient);
    }));
    const nodes: { rows: number[]; column: number; endColumn: number }[] = [];
    let previousColumn = 0;
    stages.forEach((stage) => {
        const parents = stage.after.map((index) => nodes[index]);
        const inputs = Array.from(new Set([...parents.flatMap((parent) => parent.rows), ...stage.ingredients]));
        const isSetup = /^preheat/i.test(stage.action) && !stage.ingredients.length;
        const parentColumn = Math.max(0, ...parents.map((parent) => parent.column));
        let column = inputs.length ? Math.max(parentColumn + (isSetup ? 0 : 1), previousColumn) : 0;
        if (!isSetup && inputs.length) {
            const positions = inputs.map((ingredient) => rows.indexOf(ingredient));
            while (nodes.some((node, index) => {
                if ((column < node.column || column > node.endColumn) || (/^preheat/i.test(stages[index].action) && !stages[index].ingredients.length)) return false;
                const other = node.rows.map((ingredient) => rows.indexOf(ingredient));
                return other.length && Math.min(...positions) <= Math.max(...other) && Math.min(...other) <= Math.max(...positions);
            })) column++;
            previousColumn = column;
        }
        nodes.push({ rows: inputs, column, endColumn: column });
    });
    const needsGroupedRows = nodes.some((node) => {
        const positions = node.rows.map((ingredient) => rows.indexOf(ingredient));
        return positions.length > 0 && Math.max(...positions) - Math.min(...positions) + 1 !== positions.length;
    });
    if (needsGroupedRows) {
        rows.length = 0;
        const visit = (index: number) => {
            stages[index].after.forEach(visit);
            stages[index].ingredients.forEach((ingredient) => { if (!rows.includes(ingredient)) rows.push(ingredient); });
        };
        const referenced = stages.flatMap((stage) => stage.after);
        stages.forEach((_, index) => { if (!referenced.includes(index)) visit(index); });
    }
    const columns = Math.max(1, ...nodes.map((node) => node.column));
    const occupied = rows.map(() => Array(columns + 1).fill(false));
    nodes.forEach((node, index) => {
        if (!node.rows.length || (/^preheat/i.test(stages[index].action) && !stages[index].ingredients.length)) return;
        const positions = node.rows.map((ingredient) => rows.indexOf(ingredient));
        for (let row = Math.min(...positions); row <= Math.max(...positions); row++) occupied[row][node.column] = true;
    });
    nodes.forEach((node, index) => {
        if (!node.rows.length || (/^preheat/i.test(stages[index].action) && !stages[index].ingredients.length)) return;
        const positions = node.rows.map((ingredient) => rows.indexOf(ingredient));
        const from = Math.min(...positions), to = Math.max(...positions);
        while (node.column > 1 && Array.from({ length: to - from + 1 }, (_, offset) => occupied[from + offset][node.column - 1]).every((used) => !used)) {
            node.column--;
            for (let row = from; row <= to; row++) occupied[row][node.column] = true;
        }
        while (node.endColumn < columns && Array.from({ length: to - from + 1 }, (_, offset) => occupied[from + offset][node.endColumn + 1]).every((used) => !used)) {
            node.endColumn++;
            for (let row = from; row <= to; row++) occupied[row][node.endColumn] = true;
        }
    });
    return { rows, nodes, columns };
};

const RecipeGrid: React.FC<Props> = ({ title, stages, ingredients, scaleAction }) => {
    const { rows, nodes, columns } = layoutRecipeGrid(stages);
    const emptyCells: { column: number; start: number; end: number }[] = [];
    for (let column = 1; column <= columns; column++) {
        const occupied = rows.map(() => false);
        nodes.forEach((node, index) => {
            if ((column < node.column || column > node.endColumn) || (/^preheat/i.test(stages[index].action) && !stages[index].ingredients.length)) return;
            const positions = node.rows.map((ingredient) => rows.indexOf(ingredient));
            if (!positions.length) return;
            for (let row = Math.min(...positions); row <= Math.max(...positions); row++) occupied[row] = true;
        });
        for (let row = 0; row < rows.length;) {
            const firstAction = Math.min(columns + 1, ...nodes.filter((node, index) => node.rows.includes(rows[row]) && !(/^preheat/i.test(stages[index].action) && !stages[index].ingredients.length)).map((node) => node.column));
            if (occupied[row] || column < firstAction) { row++; continue; }
            const start = row;
            while (row < rows.length && !occupied[row] && column >= Math.min(columns + 1, ...nodes.filter((node, index) => node.rows.includes(rows[row]) && !(/^preheat/i.test(stages[index].action) && !stages[index].ingredients.length)).map((node) => node.column))) row++;
            emptyCells.push({ column, start, end: row });
        }
    }
    return (
        <div className="recipe-grid-scroll" role="region" aria-label={`${title} cooking grid`} tabIndex={0}>
            <div className="recipe-grid-sheet" style={{ width: `max(100%, ${180 + columns * 100}px)` }}>
                {stages.filter((stage) => /^preheat/i.test(stage.action) && !stage.ingredients.length).map((stage) => (
                    <div className="recipe-grid-setup" key={`setup-${stage.instruction}`}>{scaleAction(stage.action)}</div>
                ))}
            <div className="recipe-method-grid" style={{ width: `max(100%, ${180 + columns * 100}px)`, gridTemplateColumns: `minmax(170px, 1.4fr) repeat(${columns}, minmax(100px, 1fr))`, gridTemplateRows: `repeat(${rows.length}, minmax(42px, auto))` }}>
                {rows.map((ingredient, row) => {
                    const firstAction = Math.min(columns + 1, ...nodes.filter((node, index) => node.rows.includes(ingredient) && !(/^preheat/i.test(stages[index].action) && !stages[index].ingredients.length)).map((node) => node.column));
                    return <div className={`recipe-grid-ingredient ${row === rows.length - 1 ? 'recipe-grid-cell-bottom' : ''}`} key={`ingredient-${ingredient}`} style={{ gridColumn: `1 / ${firstAction + 1}`, gridRow: row + 1 }}>{ingredients[ingredient]}</div>;
                })}
                {emptyCells.map(({ column, start, end }) => (
                    <div aria-hidden="true" className={`recipe-grid-empty ${end === rows.length ? 'recipe-grid-cell-bottom' : ''}`} key={`empty-${column}-${start}`} style={{ gridColumn: column + 1, gridRow: `${start + 1} / ${end + 1}` }} />
                ))}
                {stages.map((stage, index) => {
                    if (/^preheat/i.test(stage.action) && !stage.ingredients.length) return null;
                    const node = nodes[index];
                    const positions = node.rows.map((ingredient) => rows.indexOf(ingredient));
                    if (!positions.length) return null;
                    return (
                        <div className={`recipe-grid-action ${Math.max(...positions) === rows.length - 1 ? 'recipe-grid-cell-bottom' : ''}`} key={index} style={{ gridColumn: `${node.column + 1} / ${node.endColumn + 2}`, gridRow: `${Math.min(...positions) + 1} / ${Math.max(...positions) + 2}` }}>
                            {scaleAction(stage.action)}
                        </div>
                    );
                })}
            </div>
            </div>
        </div>
    );
};

export default RecipeGrid;
