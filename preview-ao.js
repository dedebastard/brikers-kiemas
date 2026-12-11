import {Matrix4} from 'three';
import {ContactAOPass} from './contact-ao.js';

export class PreviewAO extends ContactAOPass {
  constructor(scene,camera){
    super(scene,camera);
    this.viewMatrix=new Matrix4();
    this.projection=new Matrix4();
    this.invalid=true;
    // Still frames shift the camera by a fraction of a pixel. The blurred contact
    // shading from the first frame is kept for them.
    this.hold=false;
  }
  setSize(width,height){
    super.setSize(width,height);
    this.invalid=true;
  }
  render(renderer,writeBuffer,readBuffer){
    const camera=this.camera;
    if(this.invalid || (!this.hold && (!this.viewMatrix.equals(camera.matrixWorldInverse) || !this.projection.equals(camera.projectionMatrix)))){
      super.render(renderer,writeBuffer,readBuffer);
      this.viewMatrix.copy(camera.matrixWorldInverse);this.projection.copy(camera.projectionMatrix);
      this.invalid=false;
    }else{
      // Only the grass moves. The filtered contact texture remains in the same screen space.
      this._renderPass(renderer,this.copyMaterial,readBuffer);
    }
  }
}
