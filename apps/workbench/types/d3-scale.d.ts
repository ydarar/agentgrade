declare module "d3-scale" {
  export interface ScaleLinear<Range = number, Output = Range> {
    (value: number): Output;
    domain(values: readonly number[]): ScaleLinear<Range, Output>;
    range(values: readonly Range[]): ScaleLinear<Range, Output>;
    clamp(value?: boolean): ScaleLinear<Range, Output>;
  }

  export function scaleLinear<Range = number, Output = Range>(): ScaleLinear<Range, Output>;
}
