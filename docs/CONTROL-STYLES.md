# Relay control styles

The app loads `relay-controls.css` after `style.css`. Add `relay-control` and one variant to an existing button or navigation control.

| Classes | Use |
| --- | --- |
| `relay-control relay-primary` | The main action in a local group, such as the auth form submit, Shop all gear, or Send in Ask Relay. |
| `relay-control relay-secondary` | A companion action, such as Ending soon or Create a buyer account on the sign-in screen. |
| `relay-control relay-quiet` | Low-emphasis navigation, including Market and the back action. |
| `relay-control relay-quiet relay-icon` | Standalone arrow controls. Give each control an accessible name. The target is 44 by 44 CSS pixels. |
| `relay-compact` | A 36px minimum height and narrower padding for controls inside dense panels. Use the 44px default for form actions and standalone navigation. |

For sign-in, account creation, and seller sign-in, keep the submit button filled and apply the outline to companion account-flow actions. Keep native form and disabled behavior. Form layout can set widths and spacing on its own container. The shared classes supply the focus and disabled styles.

The shelf and All Gear both render `ListingFacts`. The status chip uses a plain span inside the existing listing card action, with no focus stop or live announcement. The card handles opening the listing. Category cards and campaign hotspots keep their own artwork and layout.
