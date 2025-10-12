import { ChangeEvent, useState } from "react";
import reactCSS from 'reactcss'
import { CirclePicker, ColorChangeHandler, ColorResult, SketchPicker } from 'react-color'
// https://casesandberg.github.io/react-color/#usage-install


type ColorPickerProps = {
    onChangeComplete?: (color: ColorResult, event: ChangeEvent<HTMLInputElement>) => void;
    pickerOn: boolean;
    color: string | undefined;
};

const ColorPicker = ({ onChangeComplete, color, pickerOn }: ColorPickerProps) => {
    const [showColorPicker, setShowColorPicker] = useState<boolean>(false);
    // const [selectedColor, setSelectedColor] = useState<string | undefined>(color);

    const myCustomColors = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF'];

    const handleClick = () => {
        if (pickerOn) {
            setShowColorPicker(!showColorPicker)
        }
        // setSelectedColor(color ?? '')
    };

    const handleClose = () => {
        setShowColorPicker(false)
    };

    const styles: { [key: string]: React.CSSProperties } = reactCSS({
        'default': {
            color: {
                width: '28px',
                height: '28px',
                borderRadius: '14px',
                background: `${color}`,
            },
            swatch: {
                padding: '2px',
                background: '#fff',
                borderRadius: '16px',
                boxShadow: '0 0 0 1px rgba(0,0,0,.1)',
                display: 'inline-block',
                cursor: 'pointer',
            },
            popover: {
                position: 'absolute',
                zIndex: '2',
            },
            cover: {
                position: 'fixed',
                top: '0px',
                right: '0px',
                bottom: '0px',
                left: '0px',
            },
        },
    });

    return (
        <div>
            <div
                style={styles.swatch}
                onClick={handleClick}
            >
                <div style={styles.color} />
            </div>
            {showColorPicker &&
                <div style={styles.popover}>
                    <div style={styles.cover} onClick={handleClose} />
                    <CirclePicker
                        // colors={myCustomColors}
                        color={color}
                        onChange={() => setShowColorPicker(false)}
                        onChangeComplete={onChangeComplete}
                    />
                </div>}

        </div>
    )
}

export default ColorPicker