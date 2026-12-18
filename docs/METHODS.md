# How Rainprint computes a flood

## Conservation law

Each square cell stores depth $h$ in metres and discharge per unit width $q=(hu,hv)$ in m²/s. The index $x$ increases east and $y$ increases south. For bed elevation $z$, rainfall $r$, intake $i$ and drain capture $d$ in m/s, the surface balance is

$$
\partial_t h + \nabla\cdot q = r - i - d .
$$

Ignoring source splitting for a moment, momentum obeys

$$
\partial_t q+\nabla\cdot(q\otimes q/h+g h^2 I/2)
=-gh\nabla z-gn^2 |q|q / h^{7/3}.
$$

Rain adds no horizontal momentum. Removed water takes the local velocity with it. All coordinates, routing and ledger entries use SI. Display conversions happen at the interface.

## A single face, two forces

The [Float64 implementation](../src/model/flow.ts) uses a first-order Godunov update and an HLL Riemann solver. It reconstructs the left and right states following [Chen and Noelle](https://doi.org/10.1137/15M1053074). For $w=z+h$,

$$z^*=\min(\max(z_L,z_R),w_L,w_R),\quad h_j^*=\max(0,\min(w_j-z^*,h_j)).$$

The HLL states retain the original cell velocities. Signal speeds bound $u\pm\sqrt{gh^*}$ on wet faces. At a dry front the expansion speed on the dry side uses twice the wet celerity. If both sides are dry the transported mass is zero. With opposing signal speeds the HLL flux of conserved variables $U$ is

$$F=\frac{s_R F_L-s_L F_R+s_Ls_R(U_R-U_L)}{s_R-s_L}.$$

Both cells use this same mass flux. For momentum normal to the face, each side adds $\tfrac12g(h_j^*+h_j)(z^*-z_j)$ to the HLL momentum flux. This retains the force on the upper cell of a steep step. Computing $z^*-z_j$ from bed differences keeps a shallow film independent of the elevation datum. Tangential momentum is advected. North–south faces swap the velocity components.

The semi-implicit friction divisor is $1+\Delta t\,gn^2|q^{new}|/h^{7/3}$, using discharge after transport and before friction. Depths of at most one micrometre carry no momentum. The time step is the smaller of $\Delta x/4$ seconds and $0.25\Delta x/\max(\max(|u|,|v|)+\sqrt{gh})$, shortened at forcing changes and output times. Analytic tests include reflecting and inflow boundaries. The city mesh uses downward-sloping open ghosts at the outer edges and excludes mass entering from a ghost.

## Reproduction

The supplied [C prototype](../reference/rainprint_ref.c) predates this implementation. Compile it with a C compiler at high optimization, run it and save its standard output as a text file. Run `node scripts/parse-comparison.ts path-to-output.txt` to extract the comparison with classic hydrostatic reconstruction and the Froude-limited local-inertial scheme. The parser requires a successful run. The TypeScript gates run independently with `npm run bench`. The rough basin uses a deterministic pseudo-random placement of raised blocks. It is an analytical test fixture, separate from all NYC runs.

The [parameter register](../src/model/parameters.json) records units, values, sensitivity ranges and sources. A sensitivity range describes a possible perturbation, not a statistical confidence interval.
